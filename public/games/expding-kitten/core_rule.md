# Exploding Kittens — Core Rules (Original Edition)

> Tài liệu luật lõi dùng để implement game **Exploding Kittens** trên nền tảng multi-game hiện tại (cùng repo với Bomb Buster).
> Nguồn: rulebook chính thức "Exploding Kittens – The Rules, Original Edition" (©2025, LONS-202504-79).
> Stack: **FE** Next.js 14 (App Router) · **BE** Laravel 12 (PHP) · **DB** MySQL.
>
> Quy ước: phần **[RULE]** là luật gốc từ rulebook — không được thay đổi. Phần **[IMPL]** là quyết định triển khai cho bản online (do luật giấy không quy định).

---

## 0. Vị trí file & cấu trúc source đề xuất

Repo hiện tại:

```
bombbuster/
├── AGENTS.md
├── be/            # Laravel 12 – backend dùng chung cho mọi game
├── fe/            # Next.js 14 – frontend dùng chung cho mọi game
├── docs/
├── sfx/
└── ...
```

Đề xuất tổ chức để thêm nhiều game dùng chung backend:

```
docs/
└── games/
    ├── bomb-buster/
    │   └── core_rule.md
    └── exploding-kittens/
        └── core_rule.md          ← file này

be/
├── app/
│   ├── Core/                         # Dùng chung mọi game
│   │   ├── Contracts/GameEngine.php  # interface engine
│   │   ├── Models/                   # Room, RoomPlayer, Match, MatchEvent
│   │   ├── Services/RoomService.php
│   │   ├── Services/MatchService.php # load state → engine → persist → broadcast
│   │   └── Events/                   # broadcast event chung (MatchUpdated, ...)
│   └── Games/
│       ├── BombBuster/
│       └── ExplodingKittens/
│           ├── ExplodingKittensEngine.php   # implements GameEngine
│           ├── Enums/CardType.php, Phase.php, ActionType.php
│           ├── Actions/              # mỗi action 1 class: PlayCard, Draw, PlayNope, ...
│           ├── State/GameState.php   # (de)serialize JSON
│           └── Views/PlayerView.php  # lọc thông tin ẩn theo từng người chơi
├── config/games.php                  # registry: slug → engine class, min/max players
└── tests/Games/ExplodingKittens/     # test luật (bắt buộc cho mọi rule ở dưới)

fe/
├── app/
│   ├── (lobby)/                      # lobby, room dùng chung
│   └── games/
│       ├── bomb-buster/
│       └── exploding-kittens/
│           ├── page.tsx
│           └── components/           # Hand, DrawPile, DiscardPile, NopeTimer, ...
└── lib/
    ├── core/                         # api client, socket, room hooks dùng chung
    └── games/exploding-kittens/      # types, selectors theo PlayerView
```

### Interface engine dùng chung (BE)

```php
interface GameEngine
{
    public static function slug(): string;                     // 'exploding-kittens'
    public static function playerRange(): array;               // [2, 5]
    public function setup(array $playerIds, array $options, int $seed): array;  // → state
    public function validate(array $state, string $playerId, array $action): void; // throw nếu sai luật
    public function apply(array $state, string $playerId, array $action): array;   // → new state + events
    public function tick(array $state, \DateTimeInterface $now): array;           // xử lý timeout (Nope window, ...)
    public function viewFor(array $state, ?string $playerId): array;              // ẩn thông tin
    public function isFinished(array $state): bool;
}
```

Nguyên tắc chung cho mọi game:
- **Server-authoritative**: mọi xáo bài, random, kiểm tra luật chạy ở BE. FE chỉ gửi *intent*.
- **Thông tin ẩn không bao giờ rời server** nếu không thuộc quyền của người nhận (bài trên tay người khác, thứ tự draw pile).
- Mọi thay đổi state ghi vào `match_events` (append-only) → replay/debug được.
- State lưu JSON trong `matches.state` + cột `version` (optimistic lock) để chống race condition khi nhiều người gửi Nope cùng lúc.

---

## 1. Tổng quan

**[RULE]**
- Số người chơi: **2–5**.
- Bộ bài: **56 lá**.
- Người chơi lần lượt rút bài từ Draw Pile. Ai rút trúng **Exploding Kitten** mà không có **Defuse** thì **nổ** và bị loại.
- Các lá còn lại là công cụ để tránh nổ.
- **Người cuối cùng còn sống thắng.**

---

## 2. Bộ bài (56 lá)

| CardType (enum)   | Tên hiển thị      | SL | Nhóm      | Bị Nope được? |
|-------------------|-------------------|----|-----------|---------------|
| `EXPLODING_KITTEN`| Exploding Kitten  | 4  | special   | ❌            |
| `DEFUSE`          | Defuse            | 6  | special   | ❌            |
| `ATTACK`          | Attack (2x)       | 4  | action    | ✅            |
| `FAVOR`           | Favor             | 4  | action    | ✅            |
| `NOPE`            | Nope              | 5  | reaction  | ✅ (Nope trên Nope) |
| `SHUFFLE`         | Shuffle           | 4  | action    | ✅            |
| `SKIP`            | Skip              | 4  | action    | ✅            |
| `SEE_THE_FUTURE`  | See the Future (3x)| 5 | action    | ✅            |
| `CAT_1`..`CAT_5`  | Cat Cards (5 loại)| 4 mỗi loại = 20 | cat | ✅ (khi chơi combo) |

Kiểm tra: 4 + 6 + 4 + 4 + 5 + 4 + 4 + 5 + 20 = **56**.

**[IMPL]** Mỗi lá có `id` duy nhất (vd `ATTACK_02`) để truy vết; `type` dùng cho luật. Combo so khớp theo `type` ("cùng tên").

> ⚠️ "Exploding Kittens" và artwork/tên lá là tài sản của Exploding Kittens Inc. Nếu public sản phẩm, đổi tên/hình theo bộ asset riêng — `CardType` giữ nguyên, chỉ đổi lớp hiển thị (i18n/asset map ở FE).

---

## 3. Chuẩn bị (Setup)

**[RULE]** Theo thứ tự:

1. Tách toàn bộ **4 Exploding Kitten** ra khỏi bộ bài.
2. Tách toàn bộ **6 Defuse**, chia **1 Defuse cho mỗi người**.
3. Defuse thừa: **xáo 2 lá trở lại bộ bài**, phần còn lại loại khỏi game.
   - 5 người chỉ thừa 1 Defuse → xáo 1 lá đó vào.
4. Xáo bộ bài, chia **7 lá úp** cho mỗi người → mỗi người có **8 lá** (7 + 1 Defuse). Bài trên tay là bí mật.
5. Chèn số Exploding Kitten = **số người chơi − 1** vào bộ bài; số Kitten thừa loại khỏi game.
6. Xáo bộ bài, đặt úp ở giữa → **Draw Pile**. Để chỗ cho **Discard Pile**.
7. Chọn người đi trước.

Bảng tóm tắt:

| Người chơi | Defuse thêm vào deck | Kitten vào deck |
|-----------|----------------------|-----------------|
| 2         | 2                    | 1               |
| 3         | 2                    | 2               |
| 4         | 2                    | 3               |
| 5         | 1                    | 4               |

### Biến thể chơi nhanh (khuyến nghị cho 2–3 người)
**[RULE]** Trước khi chèn Kitten (sau bước 4), **loại ngẫu nhiên ~1/3 bộ bài còn lại** khỏi game (không ai biết lá nào bị loại), rồi chèn Kitten và xáo.

**[IMPL]**
- `options.fastVariant: bool` (mặc định `true` khi 2–3 người, có thể tắt trong phòng).
- Số lá loại = `floor(count(drawPile) / 3)`.
- Người đi trước: random bằng seed của match (`options.firstPlayer` cho phép chủ phòng chọn).
- Seed random lưu trong state để replay/test được; không gửi seed cho client.

---

## 4. Lượt chơi

**[RULE]** Trong lượt của mình, người chơi:

1. **Play** — đánh 0..n lá từ tay, ngửa lên Discard Pile, làm theo lá. Sau khi xử lý xong một lá có thể đánh tiếp lá khác, không giới hạn số lượng.
   **hoặc Pass** — không đánh lá nào.
2. **Draw** — kết thúc lượt bằng cách rút lá trên cùng của Draw Pile vào tay.

> **Play-or-Pass, then Draw.**

- Thứ tự lượt: **theo chiều kim đồng hồ** (thứ tự ghế `seat` tăng dần, bỏ qua người đã nổ).
- **Không có giới hạn bài trên tay** (min/max). Hết bài trên tay thì không có gì đặc biệt.
- Draw Pile không bao giờ cạn vì số Kitten = số người − 1.

**[IMPL]** Một lượt được kết thúc bởi một trong các cách: rút bài (Draw), Skip, Attack, hoặc nổ.

---

## 5. Hiệu ứng từng lá

### 5.1 Exploding Kitten
**[RULE]**
- Rút trúng → **phải lật ngay**.
- Nếu đánh được Defuse → được cứu (xem 5.2). Nếu không → **chết**.
- Khi chết: Kitten đặt ngửa trước mặt người đó (mọi người thấy), các lá còn lại trên tay úp xuống trước mặt (không còn tham gia game).
- Không thể bị Nope.

**[IMPL]**
- Người chết: `status = EXPLODED`, toàn bộ bài trên tay chuyển vào `players[].graveyard` (không quay lại game), Kitten đặt ở `players[].killedBy`.
- Nếu người chết đang còn lượt do Attack → **các lượt còn lại bị huỷ**, chuyển sang người kế tiếp với 1 lượt.
- Nếu có Defuse, có tự động dùng hay không: **cho người chơi chọn** (phase `AWAITING_DEFUSE`), không tự động; timeout → tự dùng Defuse nếu có (xem §8).

### 5.2 Defuse
**[RULE]**
- Chỉ đánh được khi vừa rút Exploding Kitten, thay vì chết. Defuse vào Discard Pile.
- Sau đó lấy Kitten, **không xem hay đổi thứ tự** các lá khác, bí mật đặt lại vào Draw Pile **ở bất kỳ vị trí nào**.
- **Lượt của bạn kết thúc** sau khi đánh lá này.
- Không thể bị Nope.

**[IMPL]**
- Phase `AWAITING_KITTEN_PLACEMENT`: người chơi chọn `position` ∈ `[0, len(drawPile)]` (0 = trên cùng). FE hiển thị slider/"Top / 2nd / … / Bottom / Random".
- Vị trí chỉ người đó biết; với người khác chỉ broadcast "X đã đặt lại Kitten".
- "Kết thúc lượt" = hoàn tất 1 lượt (tương đương lượt rút bài). Nếu đang còn lượt do Attack thì vẫn phải chơi lượt còn lại.

### 5.3 Attack (2x)
**[RULE]**
- Kết thúc lượt **không cần rút bài**, buộc người kế tiếp chơi **2 lượt liên tiếp**.
- **Cộng dồn**: nếu nạn nhân của Attack đánh Attack trong bất kỳ lượt nào của họ, các lượt chưa chơi của họ (kể cả lượt hiện tại) được chuyển sang nạn nhân mới **cộng thêm 2**.
  - Nạn nhân có 2 lượt, đánh Attack ngay lượt đầu → người kế tiếp chơi **4** lượt.
  - Nạn nhân chơi xong 1 lượt, đánh Attack ở lượt thứ 2 → người kế tiếp chơi **3** lượt.

**[IMPL]** State có `turnsRemaining` cho người đang đến lượt (mặc định 1).

```
onAttackResolved():
    if currentPlayerIsUnderAttack:          // turnsRemaining > 1 hoặc lượt hiện tại sinh ra từ Attack
        next.turnsRemaining = current.turnsRemaining + 2
    else:
        next.turnsRemaining = 2
    current.turnsRemaining = 0
    advanceToNextAlivePlayer()
```

Lưu ý: luật nói "nạn nhân của Attack". Để khớp cả hai ví dụ, dùng công thức `next = turnsRemaining(current) + 2` khi current đang bị Attack (bao gồm cả lượt cuối cùng của chuỗi: còn 1 lượt → 3), và `= 2` khi lượt bình thường. Cần cờ `underAttack` vì người chơi bình thường cũng có `turnsRemaining = 1`.

### 5.4 Skip
**[RULE]**
- Kết thúc lượt ngay, **không rút bài**.
- Nếu dùng để đỡ Attack: chỉ kết thúc **1** trong các lượt. 2 Skip mới hết 2 lượt.

**[IMPL]** `turnsRemaining -= 1`; nếu về 0 → sang người kế tiếp (1 lượt, `underAttack = false`); nếu còn → vẫn là người đó, bắt đầu lượt mới.

### 5.5 Favor
**[RULE]** Chọn bất kỳ người chơi khác, buộc họ đưa cho bạn **1 lá**. **Người bị chọn tự chọn lá đưa.**

**[IMPL]**
- Target phải còn sống và khác mình. Cho phép chọn target có 0 lá? → **Không cho chọn** (FE disable) để tránh lá bị phí; nếu luật cần chặt chẽ có thể cho phép và hiệu ứng = không có gì.
- Phase `AWAITING_FAVOR_CHOICE` (người phải chọn là target). Timeout → server chọn ngẫu nhiên 1 lá.

### 5.6 Shuffle
**[RULE]** Xáo ngẫu nhiên Draw Pile để không ai biết thứ tự.

**[IMPL]** Xáo bằng RNG server. Mọi "kiến thức" về thứ tự (từ See the Future, vị trí đặt Kitten) coi như vô hiệu — FE xoá thông tin peek đã lưu.

### 5.7 See the Future (3x)
**[RULE]** Xem riêng **3 lá trên cùng** của Draw Pile rồi đặt lại **đúng thứ tự cũ**. Không cho người khác xem.

**[IMPL]**
- Nếu Draw Pile < 3 lá thì xem hết số còn lại.
- Gửi kết quả qua **private channel** của người chơi, không broadcast. Log công khai: "X đã xem tương lai".

### 5.8 Nope
**[RULE]**
- Chặn **mọi hành động trừ Exploding Kitten và Defuse**. Coi như lá bên dưới chưa từng tồn tại.
- Có thể Nope một Nope → thành "Yup", và cứ thế tiếp.
- Đánh được **bất kỳ lúc nào trước khi hành động bắt đầu, kể cả không phải lượt mình**.
- Lá bị Nope vẫn mất, nằm lại Discard Pile.
- Nope được cả **Special Combo**.

**[IMPL] — Reaction window (quan trọng nhất cho bản online)**
- Khi một lá/combo có thể bị Nope được đánh ra, state chuyển sang phase `REACTION_WINDOW` với `pendingAction` và `nopeChain = []`.
- Mọi người chơi còn sống (kể cả người đánh) có Nope đều có thể đánh trong window.
- Mỗi lần có Nope mới → **reset timer** (mặc định `nopeWindowMs = 3000`, cấu hình được).
- Hết thời gian không ai Nope → resolve:
  - `len(nopeChain)` chẵn → hành động **được thực hiện**.
  - `len(nopeChain)` lẻ → hành động **bị huỷ** (lá vẫn ở Discard Pile).
- Chống race: xử lý Nope theo thứ tự server nhận, kiểm tra `version` của state; Nope gửi tới sau khi window đóng → reject.
- FE: hiển thị đồng hồ đếm ngược + nút NOPE lớn cho ai có Nope. Có thể thêm toggle "auto-pass" để rút ngắn window khi mọi người đều bấm pass (window đóng sớm khi tất cả người có Nope đã pass).
- Bản thân lá Nope không cần window riêng khi được đánh — nó chỉ là một phần tử trong `nopeChain`.

### 5.9 Cat Cards (5 loại, mỗi loại 4 lá)
**[RULE]** Tự thân không có tác dụng. Đánh **cặp 2 lá giống nhau** để **cướp ngẫu nhiên 1 lá** từ một người chơi bất kỳ. Cũng dùng được trong Special Combo.

---

## 6. Special Combos

**[RULE]** (Rulebook khuyên áp dụng sau ván đầu tiên.)

### Two of a Kind (đôi)
- Áp dụng cho **bất kỳ 2 lá cùng tên** (không chỉ Cat Cards: 2 Shuffle, 2 Attack, …).
- Bỏ qua chữ trên lá; hiệu ứng: **cướp ngẫu nhiên 1 lá** từ người chơi khác.

### Three of a Kind (bộ ba)
- 3 lá cùng tên. **Gọi tên một lá** muốn lấy từ người chơi khác. Họ có thì phải đưa, không có thì bạn không được gì.
- Bỏ qua chữ trên lá.

**[IMPL]**
- Action: `PLAY_COMBO { cardIds: [..], targetPlayerId, namedCardType? }`. Validate: đúng 2 hoặc 3 lá, cùng `type`, đều thuộc tay mình, target hợp lệ (còn sống, ≠ mình).
- `EXPLODING_KITTEN` không bao giờ nằm trên tay nên không thể dùng trong combo. `DEFUSE` cùng tên → **cho phép** dùng làm combo (luật nói "ANY pair"), nhưng FE nên cảnh báo.
- `namedCardType` (bộ ba) được chọn **trước** reaction window để Nope có đủ thông tin.
- Đôi: cướp ngẫu nhiên → FE của người bị cướp có thể hiển thị hiệu ứng "chọn lá úp", nhưng **kết quả random quyết định ở server**.
- Target có 0 lá: cho phép, hiệu ứng = không có gì (hoặc FE disable — đồng bộ với Favor).
- Combo có thể bị Nope (đi qua `REACTION_WINDOW`).

---

## 7. Kết thúc game

**[RULE]** Mọi người lần lượt nổ, **người cuối cùng còn sống thắng**.

**[IMPL]**
- Sau mỗi lần nổ: nếu `alivePlayers == 1` → phase `GAME_OVER`, `winnerId`.
- Ghi kết quả vào bảng dùng chung (`matches.winner_id`, `match_players.placement` — thứ hạng theo thứ tự nổ ngược).
- Người rời phòng/mất kết nối quá `disconnectGraceMs` → coi như nổ (không cần Kitten), bài của họ loại khỏi game. Số Kitten trong deck vẫn giữ nguyên (game vẫn kết thúc bình thường vì còn ≥ số cần thiết).

---

## 8. State machine

```
SETUP
  └─► TURN_ACTION (người chơi hiện tại: đánh lá / combo / rút bài)
        ├─ play ATTACK|SKIP|FAVOR|SHUFFLE|SEE_THE_FUTURE|combo
        │     └─► REACTION_WINDOW (Nope chain, timer)
        │             ├─ bị huỷ ──────────────────────────► TURN_ACTION
        │             └─ resolve:
        │                  SEE_THE_FUTURE / SHUFFLE ───────► TURN_ACTION
        │                  FAVOR ─► AWAITING_FAVOR_CHOICE ─► TURN_ACTION
        │                  COMBO_2 / COMBO_3 ──────────────► TURN_ACTION
        │                  SKIP / ATTACK ──────────────────► END_TURN
        └─ DRAW
              ├─ lá thường ───────────────────────────────► END_TURN
              └─ EXPLODING_KITTEN
                    ├─ có Defuse ─► AWAITING_DEFUSE ─► AWAITING_KITTEN_PLACEMENT ─► END_TURN
                    └─ không / từ chối ─► EXPLODE ─► (GAME_OVER | NEXT_PLAYER)

END_TURN: turnsRemaining -= 1 → còn lượt ? TURN_ACTION (cùng người) : NEXT_PLAYER
NEXT_PLAYER: người còn sống kế tiếp, turnsRemaining = 1 (hoặc theo Attack)
```

Timeout mặc định **[IMPL]** (cấu hình trong `config/games.php` hoặc options phòng):

| Phase                      | Timeout   | Hành động khi hết giờ               |
|----------------------------|-----------|-------------------------------------|
| `TURN_ACTION`              | 45s       | Tự động DRAW                        |
| `REACTION_WINDOW`          | 3s/Nope   | Resolve theo số Nope                |
| `AWAITING_FAVOR_CHOICE`    | 15s       | Đưa ngẫu nhiên 1 lá                 |
| `AWAITING_DEFUSE`          | 15s       | Tự dùng Defuse                      |
| `AWAITING_KITTEN_PLACEMENT`| 15s       | Đặt vị trí ngẫu nhiên               |

Timeout chạy bằng scheduled job/queue gọi `engine->tick()`; state lưu `phaseDeadline` (UTC) để FE hiển thị đồng hồ.

---

## 9. State JSON (tham khảo)

```jsonc
{
  "version": 42,
  "phase": "TURN_ACTION",
  "phaseDeadline": "2026-12-08T01:40:00Z",
  "seed": 123456,                       // KHÔNG gửi cho client
  "options": { "fastVariant": true, "nopeWindowMs": 3000 },
  "players": [
    { "id": "u1", "seat": 0, "status": "ALIVE", "hand": ["DEFUSE_01", "CAT_3_02"], "killedBy": null }
  ],
  "turn": { "playerId": "u1", "turnsRemaining": 2, "underAttack": true },
  "drawPile": ["SKIP_01", "EXPLODING_KITTEN_02"],   // index 0 = trên cùng
  "discardPile": ["ATTACK_03"],
  "removedFromGame": ["..."],
  "pending": {                          // khi phase = REACTION_WINDOW / AWAITING_*
    "action": { "type": "PLAY_COMBO", "by": "u1", "cardIds": ["CAT_1_01","CAT_1_03"], "target": "u2" },
    "nopeChain": [ { "by": "u3", "cardId": "NOPE_04" } ]
  },
  "winnerId": null
}
```

`viewFor($state, $playerId)` trả về:
- Tay của chính mình: đầy đủ. Tay người khác: **chỉ số lượng**.
- Draw Pile: **chỉ số lượng** (+ số Kitten còn lại là thông tin công khai suy ra được, có thể hiển thị để người chơi tính xác suất — luật khuyến khích đếm).
- Discard Pile: đầy đủ (ngửa).
- `pending`, `turn`, `phase`, `phaseDeadline`: đầy đủ.
- Không gửi `seed`, `removedFromGame` (bí mật ở biến thể nhanh).

---

## 10. Danh sách action (API intent từ FE)

| Action                  | Payload                                   | Ai được gửi             | Phase hợp lệ               |
|-------------------------|-------------------------------------------|-------------------------|----------------------------|
| `PLAY_CARD`             | `cardId`, `targetPlayerId?` (Favor)       | người đến lượt          | `TURN_ACTION`              |
| `PLAY_COMBO`            | `cardIds[2..3]`, `targetPlayerId`, `namedCardType?` | người đến lượt | `TURN_ACTION`          |
| `DRAW`                  | —                                         | người đến lượt          | `TURN_ACTION`              |
| `PLAY_NOPE`             | `cardId`                                  | mọi người còn sống      | `REACTION_WINDOW`          |
| `PASS_REACTION`         | —                                         | mọi người còn sống      | `REACTION_WINDOW`          |
| `GIVE_FAVOR_CARD`       | `cardId`                                  | target của Favor        | `AWAITING_FAVOR_CHOICE`    |
| `USE_DEFUSE`            | `cardId` (hoặc bỏ trống = chấp nhận nổ)    | người vừa rút Kitten    | `AWAITING_DEFUSE`          |
| `PLACE_KITTEN`          | `position` (0..len)                       | người vừa Defuse        | `AWAITING_KITTEN_PLACEMENT`|

Endpoint gợi ý (dùng chung mọi game): `POST /api/matches/{match}/actions` với body `{ type, payload, clientVersion }`. Realtime broadcast `MatchUpdated` qua private channel theo từng user (vì view khác nhau giữa người chơi).

---

## 11. Checklist test luật (BE – bắt buộc)

- [ ] Setup đúng số Defuse/Kitten cho 2, 3, 4, 5 người; mỗi người 8 lá; tổng lá = 56 trừ phần bị loại.
- [ ] Biến thể nhanh loại đúng ~1/3 trước khi chèn Kitten.
- [ ] Draw thường kết thúc lượt; người kế tiếp bỏ qua người đã nổ.
- [ ] Rút Kitten không Defuse → nổ, bài bị loại, còn 1 người → GAME_OVER.
- [ ] Defuse → đặt Kitten đúng vị trí; vị trí 0 → người kế tiếp rút trúng.
- [ ] Attack thường → người kế 2 lượt; Attack ngay lượt đầu khi bị Attack → 4; Attack ở lượt thứ 2 → 3.
- [ ] Skip khi bị Attack chỉ hết 1 lượt.
- [ ] Nope huỷ hành động; Nope-Nope khôi phục; chain lẻ/chẵn đúng; Nope không dùng được lên Kitten/Defuse.
- [ ] Nope được bởi người không đến lượt; Nope gửi sau khi window đóng bị reject.
- [ ] Favor: target tự chọn; timeout → random.
- [ ] Shuffle xoá kiến thức thứ tự; See the Future chỉ gửi cho người đánh, xem ≤ 3 lá.
- [ ] Đôi bất kỳ cùng tên → cướp random; bộ ba gọi tên → có thì lấy, không thì thôi; combo bị Nope.
- [ ] `viewFor` không lộ bài người khác / thứ tự Draw Pile / seed.
