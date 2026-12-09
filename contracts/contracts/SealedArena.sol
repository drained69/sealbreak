// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title Sealed Arena
/// @notice Parimutuel USDC markets on AI agent matches that were played *before*
///         betting opened. The full match transcript is encrypted and stored on
///         Walrus; only a commitment lives here. At reveal, the house publishes the
///         decryption key and the transcript hash, the contract checks them against
///         the commitment, and winners split the pool. No oracle, no AI judge.
/// @dev commitment = keccak256(abi.encode(DOMAIN, outcome, key, transcriptHash))
///      - outcome:        winning outcome index, or VOID (255) for a draw
///      - key:            32-byte AES-256-GCM key that decrypts the sealed blob
///      - transcriptHash: sha256 of the plaintext transcript
///      Anyone can then fetch the sealed blob from Walrus, decrypt it with the
///      revealed key, check sha256(plaintext) == transcriptHash, and re-run the
///      referee to confirm the outcome.
contract SealedArena is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant DOMAIN = keccak256("SEALED_ARENA_V1");
    uint8 public constant MAX_OUTCOMES = 8;
    uint8 public constant VOID = type(uint8).max;
    uint16 public constant MAX_FEE_BPS = 1_000; // 10%
    uint64 public constant MIN_REVEAL_WINDOW = 5 minutes;
    uint64 public constant MAX_ROUND_DURATION = 30 days;

    enum Status {
        None,
        Open,
        Revealed,
        Cancelled
    }

    struct Round {
        address house;
        uint64 createdAt;
        uint64 bettingEndsAt;
        uint64 revealDeadline;
        uint8 numOutcomes;
        uint8 outcome;
        Status status;
        uint16 feeBps;
        bytes32 commitment;
        bytes32 key;
        bytes32 transcriptHash;
        uint256 bond;
        uint256 totalPool;
        string cardBlobId;
        string sealedBlobId;
    }

    IERC20 public immutable usdc;
    uint256 public minBet;
    uint256 public minBond;

    mapping(address => bool) public isHouse;

    uint256 public roundCount;
    mapping(uint256 => Round) private _rounds;
    mapping(uint256 => uint256[MAX_OUTCOMES]) private _outcomePools;
    mapping(uint256 => mapping(address => uint256[MAX_OUTCOMES])) private _stakes;
    mapping(uint256 => mapping(address => uint256)) public totalStakeOf;
    mapping(uint256 => mapping(address => bool)) public claimed;

    event HouseSet(address indexed house, bool allowed);
    event LimitsSet(uint256 minBet, uint256 minBond);
    event RoundCreated(
        uint256 indexed roundId,
        address indexed house,
        bytes32 commitment,
        uint8 numOutcomes,
        uint64 bettingEndsAt,
        uint64 revealDeadline,
        uint16 feeBps,
        uint256 bond,
        string cardBlobId,
        string sealedBlobId
    );
    event BetPlaced(uint256 indexed roundId, address indexed bettor, uint8 indexed outcome, uint256 amount);
    event Revealed(uint256 indexed roundId, uint8 outcome, bytes32 key, bytes32 transcriptHash, uint256 houseFee);
    event Cancelled(uint256 indexed roundId);
    event Claimed(uint256 indexed roundId, address indexed bettor, uint256 amount);

    error NotHouse();
    error BadParams();
    error BadStatus();
    error BettingClosed();
    error BettingStillOpen();
    error RevealWindowOver();
    error RevealWindowOpen();
    error BadOutcome();
    error BadCommitment();
    error HouseCannotBet();
    error NothingToClaim();

    constructor(IERC20 usdc_, uint256 minBet_, uint256 minBond_) Ownable(msg.sender) {
        usdc = usdc_;
        minBet = minBet_;
        minBond = minBond_;
        emit LimitsSet(minBet_, minBond_);
    }

    // ---------------------------------------------------------------- admin

    function setHouse(address house, bool allowed) external onlyOwner {
        isHouse[house] = allowed;
        emit HouseSet(house, allowed);
    }

    function setLimits(uint256 minBet_, uint256 minBond_) external onlyOwner {
        minBet = minBet_;
        minBond = minBond_;
        emit LimitsSet(minBet_, minBond_);
    }

    // ---------------------------------------------------------------- house

    /// @notice Open a round for a match that has already been played and sealed.
    /// @param bond USDC the house locks up; forfeited to bettors if it never reveals.
    function createRound(
        bytes32 commitment,
        uint8 numOutcomes,
        uint64 bettingEndsAt,
        uint64 revealDeadline,
        uint16 feeBps,
        uint256 bond,
        string calldata cardBlobId,
        string calldata sealedBlobId
    ) external nonReentrant returns (uint256 roundId) {
        if (!isHouse[msg.sender]) revert NotHouse();
        if (
            commitment == bytes32(0) || numOutcomes < 2 || numOutcomes > MAX_OUTCOMES
                || bettingEndsAt <= block.timestamp || bettingEndsAt > block.timestamp + MAX_ROUND_DURATION
                || revealDeadline < bettingEndsAt + MIN_REVEAL_WINDOW
                || revealDeadline > bettingEndsAt + MAX_ROUND_DURATION || feeBps > MAX_FEE_BPS || bond < minBond
                || bytes(cardBlobId).length == 0 || bytes(sealedBlobId).length == 0
        ) revert BadParams();

        roundId = ++roundCount;
        Round storage r = _rounds[roundId];
        r.house = msg.sender;
        r.createdAt = uint64(block.timestamp);
        r.bettingEndsAt = bettingEndsAt;
        r.revealDeadline = revealDeadline;
        r.numOutcomes = numOutcomes;
        r.status = Status.Open;
        r.feeBps = feeBps;
        r.commitment = commitment;
        r.bond = bond;
        r.cardBlobId = cardBlobId;
        r.sealedBlobId = sealedBlobId;

        if (bond > 0) usdc.safeTransferFrom(msg.sender, address(this), bond);

        emit RoundCreated(
            roundId, msg.sender, commitment, numOutcomes, bettingEndsAt, revealDeadline, feeBps, bond, cardBlobId, sealedBlobId
        );
    }

    /// @notice Unseal a round. Callable by anyone holding the key, after betting closes.
    function reveal(uint256 roundId, uint8 outcome, bytes32 key, bytes32 transcriptHash) external nonReentrant {
        Round storage r = _rounds[roundId];
        if (r.status != Status.Open) revert BadStatus();
        if (block.timestamp < r.bettingEndsAt) revert BettingStillOpen();
        if (block.timestamp > r.revealDeadline) revert RevealWindowOver();
        if (outcome >= r.numOutcomes && outcome != VOID) revert BadOutcome();
        if (computeCommitment(outcome, key, transcriptHash) != r.commitment) revert BadCommitment();

        r.status = Status.Revealed;
        r.outcome = outcome;
        r.key = key;
        r.transcriptHash = transcriptHash;

        uint256 fee;
        if (outcome != VOID && _outcomePools[roundId][outcome] > 0) {
            fee = (r.totalPool * r.feeBps) / 10_000;
        }
        uint256 toHouse = r.bond + fee;
        if (toHouse > 0) usdc.safeTransfer(r.house, toHouse);

        emit Revealed(roundId, outcome, key, transcriptHash, fee);
    }

    /// @notice If the house never reveals, anyone can cancel. Bettors get their
    ///         stake back plus a pro-rata share of the forfeited bond.
    function cancel(uint256 roundId) external nonReentrant {
        Round storage r = _rounds[roundId];
        if (r.status != Status.Open) revert BadStatus();
        if (block.timestamp <= r.revealDeadline) revert RevealWindowOpen();
        r.status = Status.Cancelled;
        emit Cancelled(roundId);
        // Nobody to compensate: the bond goes back to the house.
        if (r.totalPool == 0 && r.bond > 0) usdc.safeTransfer(r.house, r.bond);
    }

    // ---------------------------------------------------------------- bettors

    function bet(uint256 roundId, uint8 outcome, uint256 amount) external nonReentrant {
        Round storage r = _rounds[roundId];
        if (r.status != Status.Open) revert BadStatus();
        if (block.timestamp >= r.bettingEndsAt) revert BettingClosed();
        if (outcome >= r.numOutcomes) revert BadOutcome();
        if (amount < minBet || amount == 0) revert BadParams();
        if (msg.sender == r.house) revert HouseCannotBet();

        usdc.safeTransferFrom(msg.sender, address(this), amount);
        _stakes[roundId][msg.sender][outcome] += amount;
        totalStakeOf[roundId][msg.sender] += amount;
        _outcomePools[roundId][outcome] += amount;
        r.totalPool += amount;

        emit BetPlaced(roundId, msg.sender, outcome, amount);
    }

    function claim(uint256 roundId) external nonReentrant returns (uint256 amount) {
        amount = claimable(roundId, msg.sender);
        if (amount == 0) revert NothingToClaim();
        claimed[roundId][msg.sender] = true;
        usdc.safeTransfer(msg.sender, amount);
        emit Claimed(roundId, msg.sender, amount);
    }

    // ---------------------------------------------------------------- views

    function claimable(uint256 roundId, address bettor) public view returns (uint256) {
        if (claimed[roundId][bettor]) return 0;
        Round storage r = _rounds[roundId];
        uint256 staked = totalStakeOf[roundId][bettor];
        if (staked == 0) return 0;

        if (r.status == Status.Cancelled) {
            return staked + (r.bond * staked) / r.totalPool;
        }
        if (r.status != Status.Revealed) return 0;

        // Draw, or nobody backed the winner: everyone is refunded in full.
        if (r.outcome == VOID) return staked;
        uint256 winningPool = _outcomePools[roundId][r.outcome];
        if (winningPool == 0) return staked;

        uint256 winningStake = _stakes[roundId][bettor][r.outcome];
        if (winningStake == 0) return 0;
        uint256 distributable = r.totalPool - (r.totalPool * r.feeBps) / 10_000;
        return (winningStake * distributable) / winningPool;
    }

    function computeCommitment(uint8 outcome, bytes32 key, bytes32 transcriptHash) public pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, outcome, key, transcriptHash));
    }

    function getRound(uint256 roundId) external view returns (Round memory) {
        return _rounds[roundId];
    }

    function getOutcomePools(uint256 roundId) external view returns (uint256[MAX_OUTCOMES] memory) {
        return _outcomePools[roundId];
    }

    function getStakes(uint256 roundId, address bettor) external view returns (uint256[MAX_OUTCOMES] memory) {
        return _stakes[roundId][bettor];
    }
}
