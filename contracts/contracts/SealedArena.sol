// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";

/// @title Sealed Arena
/// @notice Parimutuel USDC markets on AI agent matches that were played *before*
///         betting opened, with two twists:
///
///         1. Random pick. The house seals a bundle of several matches between the
///            same fighters. Only after betting closes does a future Arc block hash
///            pick which match counts. The house knows every match result, but not
///            which one will decide the market.
///         2. Coaching. Anyone can stake USDC behind a fighter with a short strategy
///            tip. The house feeds the tip to the fighter before its next matches and
///            records which tips it used when it opens the round. A tip's stake is a
///            bet on that fighter in that round, and winning coaches also split a
///            share of the house fee.
///
///         The full bundle is encrypted and stored on Walrus; only a commitment lives
///         here. At reveal, the house publishes the key and the bundle hash; the
///         contract checks them against the commitment. No oracle, no AI judge.
/// @dev commitment = keccak256(abi.encode(DOMAIN, uint8[] outcomes, key, transcriptHash))
///      - outcomes:       winning outcome of each sealed match, in bundle order
///      - key:            32-byte AES-256-GCM key that decrypts the sealed blob
///      - transcriptHash: sha256 of the plaintext bundle
///
///      Mainnet safety: the owner can pause new rounds, bets and tips (never claims,
///      reveals, picks or refunds), and cap the size of a single bet or tip. Bets and
///      tips also come in EIP-2612 permit flavours, so a first bet is one signature +
///      one transaction instead of approve + bet.
contract SealedArena is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant DOMAIN = keccak256("SEALED_ARENA_V2");
    uint8 public constant MAX_OUTCOMES = 8;
    uint8 public constant MAX_MATCHES = 8;
    uint8 public constant VOID = type(uint8).max;
    uint16 public constant MAX_FEE_BPS = 1_000; // 10%
    uint64 public constant MIN_REVEAL_WINDOW = 5 minutes;
    uint64 public constant MAX_ROUND_DURATION = 30 days;
    uint256 public constant MAX_TIPS_PER_ROUND = 24;
    uint256 public constant MAX_TIP_LENGTH = 140;
    /// @notice An unused tip can be withdrawn after this long.
    uint64 public constant TIP_LOCK = 1 hours;
    uint64 internal constant TIP_WITHDRAWN = type(uint64).max;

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
        uint8 numMatches;
        uint8 outcome;
        uint8 pick;
        bool picked;
        Status status;
        uint16 feeBps;
        uint16 coachShareBps;
        uint64 drawBlock;
        bytes32 commitment;
        bytes32 key;
        bytes32 transcriptHash;
        uint256 bond;
        uint256 totalPool;
        uint256 coachCut;
        string cardBlobId;
        string sealedBlobId;
    }

    struct Tip {
        address coach;
        uint64 createdAt;
        /// 0 = waiting to be used, TIP_WITHDRAWN = withdrawn, otherwise the round it backed.
        uint64 roundId;
        uint8 outcome;
        bytes32 fighterId;
        uint256 amount;
        string text;
    }

    struct CreateParams {
        bytes32 commitment;
        uint8 numOutcomes;
        uint8 numMatches;
        uint64 bettingEndsAt;
        uint64 revealDeadline;
        uint16 feeBps;
        uint256 bond;
        string cardBlobId;
        string sealedBlobId;
        /// fighterIds[i] is the fighter behind outcome i (the last outcome, Draw, has none).
        bytes32[] fighterIds;
        /// Coaching tips the fighters were given before playing.
        uint256[] tipIds;
    }

    IERC20 public immutable usdc;
    uint256 public minBet;
    uint256 public minBond;
    uint256 public minTip;
    uint16 public coachShareBps;
    /// @notice Largest single bet / tip; 0 = no cap.
    uint256 public maxBet;
    uint256 public maxTip;

    mapping(address => bool) public isHouse;

    uint256 public roundCount;
    mapping(uint256 => Round) private _rounds;
    mapping(uint256 => uint8[]) private _matchOutcomes;
    mapping(uint256 => uint256[]) private _roundTips;
    mapping(uint256 => uint256[MAX_OUTCOMES]) private _outcomePools;
    mapping(uint256 => uint256[MAX_OUTCOMES]) private _coachPools;
    mapping(uint256 => mapping(address => uint256[MAX_OUTCOMES])) private _stakes;
    mapping(uint256 => mapping(address => uint256[MAX_OUTCOMES])) private _coachStakes;
    mapping(uint256 => mapping(address => uint256)) public totalStakeOf;
    mapping(uint256 => mapping(address => bool)) public claimed;

    uint256 public tipCount;
    mapping(uint256 => Tip) private _tips;

    event HouseSet(address indexed house, bool allowed);
    event LimitsSet(uint256 minBet, uint256 minBond);
    event CoachingSet(uint256 minTip, uint16 coachShareBps);
    event CapsSet(uint256 maxBet, uint256 maxTip);
    event RoundCreated(
        uint256 indexed roundId,
        address indexed house,
        bytes32 commitment,
        uint8 numOutcomes,
        uint8 numMatches,
        uint64 bettingEndsAt,
        uint64 revealDeadline,
        uint16 feeBps,
        uint256 bond,
        string cardBlobId,
        string sealedBlobId
    );
    event BetPlaced(uint256 indexed roundId, address indexed bettor, uint8 indexed outcome, uint256 amount);
    event Coached(uint256 indexed tipId, bytes32 indexed fighterId, address indexed coach, uint256 amount, string text);
    event TipUsed(uint256 indexed tipId, uint256 indexed roundId, uint8 outcome);
    event TipWithdrawn(uint256 indexed tipId);
    event DrawScheduled(uint256 indexed roundId, uint64 drawBlock);
    event MatchPicked(uint256 indexed roundId, uint8 pick, bytes32 blockHash);
    event Revealed(
        uint256 indexed roundId, uint8 outcome, uint8[] matchOutcomes, bytes32 key, bytes32 transcriptHash, uint256 houseFee, uint256 coachCut
    );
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
    error BadTip();
    error DrawNotScheduled();
    error DrawPending();
    error DrawExpired();

    constructor(IERC20 usdc_, uint256 minBet_, uint256 minBond_) Ownable(msg.sender) {
        usdc = usdc_;
        minBet = minBet_;
        minBond = minBond_;
        minTip = minBet_;
        coachShareBps = 2_500;
        emit LimitsSet(minBet_, minBond_);
        emit CoachingSet(minBet_, 2_500);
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

    function setCaps(uint256 maxBet_, uint256 maxTip_) external onlyOwner {
        maxBet = maxBet_;
        maxTip = maxTip_;
        emit CapsSet(maxBet_, maxTip_);
    }

    /// @notice Stop new rounds, bets and tips. Claims, reveals, picks, cancels and tip
    ///         withdrawals keep working, so a pause can never trap funds.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function setCoaching(uint256 minTip_, uint16 coachShareBps_) external onlyOwner {
        if (coachShareBps_ > 10_000 || minTip_ == 0) revert BadParams();
        minTip = minTip_;
        coachShareBps = coachShareBps_;
        emit CoachingSet(minTip_, coachShareBps_);
    }

    // ---------------------------------------------------------------- coaches

    /// @notice Back a fighter with a strategy tip. The stake becomes a bet on that
    ///         fighter in the round where the house uses the tip.
    function coach(bytes32 fighterId, string calldata text, uint256 amount) external nonReentrant whenNotPaused returns (uint256 tipId) {
        return _coach(fighterId, text, amount);
    }

    /// @notice coach() with an EIP-2612 permit for the stake: no separate approve.
    function coachWithPermit(bytes32 fighterId, string calldata text, uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 tipId)
    {
        _permit(amount, deadline, v, r, s);
        return _coach(fighterId, text, amount);
    }

    function _coach(bytes32 fighterId, string calldata text, uint256 amount) internal returns (uint256 tipId) {
        uint256 len = bytes(text).length;
        if (fighterId == bytes32(0) || len == 0 || len > MAX_TIP_LENGTH || amount < minTip || (maxTip != 0 && amount > maxTip)) {
            revert BadTip();
        }
        if (isHouse[msg.sender]) revert HouseCannotBet();
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        tipId = ++tipCount;
        _tips[tipId] = Tip({
            coach: msg.sender,
            createdAt: uint64(block.timestamp),
            roundId: 0,
            outcome: 0,
            fighterId: fighterId,
            amount: amount,
            text: text
        });
        emit Coached(tipId, fighterId, msg.sender, amount, text);
    }

    /// @notice Take back a tip the house never used.
    function withdrawTip(uint256 tipId) external nonReentrant {
        Tip storage t = _tips[tipId];
        if (t.coach != msg.sender || t.roundId != 0 || block.timestamp < t.createdAt + TIP_LOCK) revert BadTip();
        t.roundId = TIP_WITHDRAWN;
        usdc.safeTransfer(msg.sender, t.amount);
        emit TipWithdrawn(tipId);
    }

    // ---------------------------------------------------------------- house

    /// @notice Open a round for a bundle of matches that has already been played and sealed.
    function createRound(CreateParams calldata p) external nonReentrant whenNotPaused returns (uint256 roundId) {
        if (!isHouse[msg.sender]) revert NotHouse();
        if (
            p.commitment == bytes32(0) || p.numOutcomes < 2 || p.numOutcomes > MAX_OUTCOMES || p.numMatches == 0
                || p.numMatches > MAX_MATCHES || p.bettingEndsAt <= block.timestamp
                || p.bettingEndsAt > block.timestamp + MAX_ROUND_DURATION
                || p.revealDeadline < p.bettingEndsAt + MIN_REVEAL_WINDOW
                || p.revealDeadline > p.bettingEndsAt + MAX_ROUND_DURATION || p.feeBps > MAX_FEE_BPS || p.bond < minBond
                || bytes(p.cardBlobId).length == 0 || bytes(p.sealedBlobId).length == 0
                || p.fighterIds.length > p.numOutcomes || p.tipIds.length > MAX_TIPS_PER_ROUND
        ) revert BadParams();

        roundId = ++roundCount;
        Round storage r = _rounds[roundId];
        r.house = msg.sender;
        r.createdAt = uint64(block.timestamp);
        r.bettingEndsAt = p.bettingEndsAt;
        r.revealDeadline = p.revealDeadline;
        r.numOutcomes = p.numOutcomes;
        r.numMatches = p.numMatches;
        r.status = Status.Open;
        r.feeBps = p.feeBps;
        r.coachShareBps = coachShareBps;
        r.commitment = p.commitment;
        r.bond = p.bond;
        r.cardBlobId = p.cardBlobId;
        r.sealedBlobId = p.sealedBlobId;

        for (uint256 i; i < p.tipIds.length; ++i) _useTip(roundId, r, p.tipIds[i], p.fighterIds);

        if (p.bond > 0) usdc.safeTransferFrom(msg.sender, address(this), p.bond);

        emit RoundCreated(
            roundId,
            msg.sender,
            p.commitment,
            p.numOutcomes,
            p.numMatches,
            p.bettingEndsAt,
            p.revealDeadline,
            p.feeBps,
            p.bond,
            p.cardBlobId,
            p.sealedBlobId
        );
    }

    function _useTip(uint256 roundId, Round storage r, uint256 tipId, bytes32[] calldata fighterIds) internal {
        Tip storage t = _tips[tipId];
        if (t.coach == address(0) || t.roundId != 0) revert BadTip();
        if (t.coach == r.house) revert HouseCannotBet();
        uint256 n = fighterIds.length;
        uint8 o = type(uint8).max;
        for (uint256 i; i < n; ++i) {
            if (fighterIds[i] == t.fighterId) {
                o = uint8(i);
                break;
            }
        }
        if (o == type(uint8).max) revert BadTip();
        t.roundId = uint64(roundId);
        t.outcome = o;
        _roundTips[roundId].push(tipId);
        _stakes[roundId][t.coach][o] += t.amount;
        _coachStakes[roundId][t.coach][o] += t.amount;
        _coachPools[roundId][o] += t.amount;
        totalStakeOf[roundId][t.coach] += t.amount;
        _outcomePools[roundId][o] += t.amount;
        r.totalPool += t.amount;
        emit TipUsed(tipId, roundId, o);
        emit BetPlaced(roundId, t.coach, o, t.amount);
    }

    /// @notice Pick which sealed match counts. Anyone can call it once betting has
    ///         closed: the first call schedules the pick for the next block, the
    ///         second (any time within 256 blocks) reads that block's hash.
    ///         reveal() also finalises a scheduled pick.
    function draw(uint256 roundId) external {
        Round storage r = _rounds[roundId];
        if (r.status != Status.Open) revert BadStatus();
        if (block.timestamp < r.bettingEndsAt) revert BettingStillOpen();
        if (r.picked || r.numMatches == 1) return;
        if (r.drawBlock == 0) {
            r.drawBlock = uint64(block.number + 1);
            emit DrawScheduled(roundId, r.drawBlock);
            return;
        }
        _finalizePick(roundId, r);
    }

    function _finalizePick(uint256 roundId, Round storage r) internal {
        if (r.drawBlock == 0) revert DrawNotScheduled();
        if (block.number <= r.drawBlock) revert DrawPending();
        bytes32 h = blockhash(r.drawBlock);
        // Too late: nobody read the hash in time. No re-roll, so the round can only be
        // cancelled (bond to bettors), which stops the house from fishing for a better pick.
        if (h == bytes32(0)) revert DrawExpired();
        r.pick = uint8(uint256(keccak256(abi.encode(h, roundId))) % r.numMatches);
        r.picked = true;
        emit MatchPicked(roundId, r.pick, h);
    }

    /// @notice Unseal a round. Callable by anyone holding the key, after betting
    ///         closes (and, for bundles, once the pick is scheduled).
    function reveal(uint256 roundId, uint8[] calldata outcomes, bytes32 key, bytes32 transcriptHash) external nonReentrant {
        Round storage r = _rounds[roundId];
        if (r.status != Status.Open) revert BadStatus();
        if (block.timestamp < r.bettingEndsAt) revert BettingStillOpen();
        if (block.timestamp > r.revealDeadline) revert RevealWindowOver();
        if (outcomes.length != r.numMatches) revert BadOutcome();
        for (uint256 i; i < outcomes.length; ++i) {
            if (outcomes[i] >= r.numOutcomes && outcomes[i] != VOID) revert BadOutcome();
        }
        if (computeCommitment(outcomes, key, transcriptHash) != r.commitment) revert BadCommitment();
        if (r.numMatches > 1 && !r.picked) _finalizePick(roundId, r);

        uint8 outcome = outcomes[r.pick];
        r.status = Status.Revealed;
        r.outcome = outcome;
        r.key = key;
        r.transcriptHash = transcriptHash;
        _matchOutcomes[roundId] = outcomes;

        uint256 fee;
        uint256 coachCut;
        if (outcome != VOID && _outcomePools[roundId][outcome] > 0) {
            fee = (r.totalPool * r.feeBps) / 10_000;
            if (_coachPools[roundId][outcome] > 0) coachCut = (fee * r.coachShareBps) / 10_000;
        }
        r.coachCut = coachCut;
        uint256 toHouse = r.bond + fee - coachCut;
        if (toHouse > 0) usdc.safeTransfer(r.house, toHouse);

        emit Revealed(roundId, outcome, outcomes, key, transcriptHash, fee - coachCut, coachCut);
    }

    /// @notice If the house never reveals, anyone can cancel. Bettors and coaches get
    ///         their stake back plus a pro-rata share of the forfeited bond.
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

    function bet(uint256 roundId, uint8 outcome, uint256 amount) external nonReentrant whenNotPaused {
        _bet(roundId, outcome, amount);
    }

    /// @notice bet() with an EIP-2612 permit: one signature + one transaction.
    function betWithPermit(uint256 roundId, uint8 outcome, uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external
        nonReentrant
        whenNotPaused
    {
        _permit(amount, deadline, v, r, s);
        _bet(roundId, outcome, amount);
    }

    /// @dev A front-run permit (someone else submitted the same signature) is fine:
    ///      the allowance is already there, so the failure is ignored.
    function _permit(uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s) internal {
        try IERC20Permit(address(usdc)).permit(msg.sender, address(this), amount, deadline, v, r, s) {} catch {}
    }

    function _bet(uint256 roundId, uint8 outcome, uint256 amount) internal {
        Round storage r = _rounds[roundId];
        if (r.status != Status.Open) revert BadStatus();
        if (block.timestamp >= r.bettingEndsAt) revert BettingClosed();
        if (outcome >= r.numOutcomes) revert BadOutcome();
        if (amount < minBet || amount == 0 || (maxBet != 0 && amount > maxBet)) revert BadParams();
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

    /// @notice Claim winnings, refunds and bond shares from many rounds in one transaction.
    ///         Rounds with nothing to claim are skipped.
    function claimMany(uint256[] calldata roundIds) external nonReentrant returns (uint256 total) {
        for (uint256 i; i < roundIds.length; ++i) {
            uint256 id = roundIds[i];
            uint256 amount = claimable(id, msg.sender);
            if (amount == 0) continue;
            claimed[id][msg.sender] = true;
            total += amount;
            emit Claimed(id, msg.sender, amount);
        }
        if (total == 0) revert NothingToClaim();
        usdc.safeTransfer(msg.sender, total);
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

        // Void, or nobody backed the winner: everyone is refunded in full.
        if (r.outcome == VOID) return staked;
        uint256 winningPool = _outcomePools[roundId][r.outcome];
        if (winningPool == 0) return staked;

        uint256 winningStake = _stakes[roundId][bettor][r.outcome];
        if (winningStake == 0) return 0;
        uint256 distributable = r.totalPool - (r.totalPool * r.feeBps) / 10_000;
        uint256 amount = (winningStake * distributable) / winningPool;
        uint256 coachStake = _coachStakes[roundId][bettor][r.outcome];
        if (coachStake > 0) amount += (r.coachCut * coachStake) / _coachPools[roundId][r.outcome];
        return amount;
    }

    function computeCommitment(uint8[] calldata outcomes, bytes32 key, bytes32 transcriptHash) public pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, outcomes, key, transcriptHash));
    }

    function getRound(uint256 roundId) external view returns (Round memory) {
        return _rounds[roundId];
    }

    function getMatchOutcomes(uint256 roundId) external view returns (uint8[] memory) {
        return _matchOutcomes[roundId];
    }

    function getRoundTips(uint256 roundId) external view returns (uint256[] memory) {
        return _roundTips[roundId];
    }

    function getTip(uint256 tipId) external view returns (Tip memory) {
        return _tips[tipId];
    }

    function getOutcomePools(uint256 roundId) external view returns (uint256[MAX_OUTCOMES] memory) {
        return _outcomePools[roundId];
    }

    function getCoachPools(uint256 roundId) external view returns (uint256[MAX_OUTCOMES] memory) {
        return _coachPools[roundId];
    }

    function getStakes(uint256 roundId, address bettor) external view returns (uint256[MAX_OUTCOMES] memory) {
        return _stakes[roundId][bettor];
    }

    function getCoachStakes(uint256 roundId, address bettor) external view returns (uint256[MAX_OUTCOMES] memory) {
        return _coachStakes[roundId][bettor];
    }
}
