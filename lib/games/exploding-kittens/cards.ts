/**
 * Bản đồ lá bài → asset + nhãn hiển thị. Tách khỏi luật: đổi bộ hình/tên (xem cảnh báo bản quyền
 * trong core_rule.md §2) chỉ cần sửa file này.
 */

const BASE = "/games/expding-kitten/cards";

const ART: Record<string, { dir: string; files: string[] }> = {
  ATTACK: {
    dir: "attack",
    files: [
      "Attack-Bear-o-Dactyl.jpg",
      "Attack-Catterwocky.jpg",
      "Attack-Crab-a-Pult.jpg",
      "Attack-Grow-a-Magnifient-Squid-Arm-and-Start-Slapping-Fat-Babies.jpg",
      "Attack-Penguin-Diarrhea.jpg",
      "Attack-Rubber-Duck-Collection.jpg",
      "Attack-Thousand-Year-Back-Hair.jpg",
      "Attack-Torture-Bunnies.jpg",
    ],
  },
  DEFUSE: {
    dir: "defuse",
    files: [
      "Defuse-Via-3AM-Flatulence.jpg",
      "Defuse-Via-Belly-Rubs.jpg",
      "Defuse-Via-Catnip-Sandwiches.jpg",
      "Defuse-Via-Catnip-Sweater.jpg",
      "Defuse-Via-Crate.jpg",
      "Defuse-Via-Flattering-LARP.jpg",
      "Defuse-Via-Laser-Pointer.jpg",
      "Defuse-Via-Tummy-Rubs.jpg",
    ],
  },
  EXPLODING_KITTEN: {
    dir: "exploding kitten",
    files: [
      "Exploding-Kitten-Alien.jpg",
      "Exploding-Kitten-C4.jpg",
      "Exploding-Kitten-Car-Off-Cliff.jpg",
      "Exploding-Kitten-House-Grenade.jpg",
      "Exploding-Kitten-Nuclear-Bombs.jpg",
      "Exploding-Kitten-Science.jpg",
      "Exploding-Kitten-TNT-Ship.jpg",
      "Exploding-Kitten-Warp-Core.jpg",
    ],
  },
  FAVOR: {
    dir: "favor",
    files: [
      "Favor-Fall-So-Deeply-in-Love.jpg",
      "Favor-Get-Enslaved-by-Party-Squirrels.jpg",
      "Favor-Give-A-Horsey-Ride-To-A-Horse.jpg",
      "Favor-Take-Your-Friends-Beard-Sailing.jpg",
      "Favor-Teach-Someone-a-New-Palindrome.jpg",
    ],
  },
  NOPE: {
    dir: "nope",
    files: [
      "Nope-A-Jackanope-Bounds-into-the-Room.jpg",
      "Nope-a-Nope-Ninja.jpg",
      "Nope-Awaken-the-Narnope.jpg",
      "Nope-Deliver-some-Nope-on-Your-Jump-Rope.jpg",
      "Nope-Feed-your-Apponent-Some-Cantanope.jpg",
      "Nope-Feed-your-Opponent-a-Nope-Sandwich.jpg",
      "Nope-Nopestradamus-Speaks-the-Truth.jpg",
      "Nope-Put-on-Your-Necktie-of-Nope.jpg",
      "Nope-The-Pope-of-Nope-has-Spoken.jpg",
      "Nope-Win-the-Nopebell-Peace-Prize.jpg",
    ],
  },
  SEE_THE_FUTURE: {
    dir: "see-the-future",
    files: [
      "See-the-Future-Ask-the-All-Seeing-Goat-Wizard.jpg",
      "See-the-Future-Attach-a-Butterfly-to-Your-Genitals.jpg",
      "See-the-Future-Crawl-Inside-a-Goat-Butt.jpg",
      "See-the-Future-Deploy-the-Special-Ops-Bunnies.jpg",
      "See-the-Future-Discover-a-Boob-Wizard.jpg",
      "See-the-Future-Drink-an-Entire-Bottle-of-Bald-Eagle-Tears.jpg",
      "See-the-Future-Fear-Upon-a-Unicorn-Enchilada.jpg",
      "See-the-Future-Rub-the-Belly-of-a-Pig-a-Corn.jpg",
      "See-the-Future-Summon-the-Mantis-Shrimp.jpg",
      "See-the-Future-Weave-an-Infinity-Boner.jpg",
    ],
  },
  SHUFFLE: {
    dir: "shuffle",
    files: [
      "Shuffle-A-Kraken-Emerges-and-Hes-Super-Upset.jpg",
      "Shuffle-A-Plague-of-Bat-Farts.jpg",
      "Shuffle-A-Transdimensional-Litter-Box-Materializes.jpg",
      "Shuffle-Abracrab-Lincoln.jpg",
      "Shuffle-An-Asparagus-Bun-Dragon-Appears.jpg",
      "Shuffle-An-Electromagnetic-Pomeranian-Storm.jpg",
      "Shuffle-Discover-You-Have-a-Toilet-Werewolf.jpg",
      "Shuffle-Smoke-Some-Crack-with-a-Baby-Owl.jpg",
    ],
  },
  SKIP: {
    dir: "skip",
    files: [
      "Skip-Commandeer-a-Bunnyraptor.jpg",
      "Skip-Crab-Walk-with-Some-Crabs.jpg",
      "Skip-Don-a-Portable-Cheetah-Butt.jpg",
      "Skip-Engage-the-Hypergoat.jpg",
      "Skip-Evade-Dirty-Sasquatch-Underpants.jpg",
      "Skip-Go-Base-Jumping-Using-a-Pair-of-Old-Lady-Boobs.jpg",
      "Skip-Play-a-Game-of-Whale-Boner-Tetherball.jpg",
      "Skip-Sail-Away-on-Your-Penis-Balloon.jpg",
    ],
  },
};

/** Mỗi loại mèo thường có một hình riêng (thư mục non-skill-card). */
const CAT_ART: Record<string, string> = {
  CAT_1: "Beard-Cat.jpg",
  CAT_2: "Tacocat.jpg",
  CAT_3: "Rainbow-Ralphing-Cat.jpg",
  CAT_4: "Hairy-Potato-Cat.jpg",
  CAT_5: "Cattermelon.jpg",
};

export const CARD_NAMES: Record<string, string> = {
  EXPLODING_KITTEN: "Exploding Kitten",
  DEFUSE: "Defuse",
  ATTACK: "Attack",
  FAVOR: "Favor",
  NOPE: "Nope",
  SHUFFLE: "Shuffle",
  SKIP: "Skip",
  SEE_THE_FUTURE: "See the Future",
  CAT_1: "Beard Cat",
  CAT_2: "Tacocat",
  CAT_3: "Rainbow Ralphing Cat",
  CAT_4: "Hairy Potato Cat",
  CAT_5: "Cattermelon",
};

export const CARD_HINTS: Record<string, string> = {
  EXPLODING_KITTEN: "Rút trúng mà không có Defuse là nổ.",
  DEFUSE: "Cứu bạn khỏi Exploding Kitten, rồi nhét mèo lại chỗ bất kỳ.",
  ATTACK: "Kết thúc lượt không rút; người kế tiếp chơi 2 lượt.",
  FAVOR: "Chọn một người, họ tự chọn đưa bạn 1 lá.",
  NOPE: "Huỷ bất kỳ hành động nào (trừ Exploding Kitten, Defuse). Có thể Nope lại Nope.",
  SHUFFLE: "Xáo ngẫu nhiên chồng bài rút.",
  SKIP: "Kết thúc lượt mà không rút bài.",
  SEE_THE_FUTURE: "Xem riêng 3 lá trên cùng chồng rút.",
  CAT_1: "Đánh đôi: cướp ngẫu nhiên 1 lá. Đánh ba: gọi tên 1 lá.",
  CAT_2: "Đánh đôi: cướp ngẫu nhiên 1 lá. Đánh ba: gọi tên 1 lá.",
  CAT_3: "Đánh đôi: cướp ngẫu nhiên 1 lá. Đánh ba: gọi tên 1 lá.",
  CAT_4: "Đánh đôi: cướp ngẫu nhiên 1 lá. Đánh ba: gọi tên 1 lá.",
  CAT_5: "Đánh đôi: cướp ngẫu nhiên 1 lá. Đánh ba: gọi tên 1 lá.",
};

export const CAT_COLORS: Record<string, string> = {
  CAT_1: "#f59e0b",
  CAT_2: "#10b981",
  CAT_3: "#8b5cf6",
  CAT_4: "#ef4444",
  CAT_5: "#0ea5e9",
};

/** Thứ tự sắp xếp tay bài. */
const TYPE_ORDER = [
  "DEFUSE",
  "NOPE",
  "ATTACK",
  "SKIP",
  "FAVOR",
  "SHUFFLE",
  "SEE_THE_FUTURE",
  "CAT_1",
  "CAT_2",
  "CAT_3",
  "CAT_4",
  "CAT_5",
  "EXPLODING_KITTEN",
];

/** "ATTACK_02" → "ATTACK", "CAT_3_01" → "CAT_3". */
export function cardType(cardId: string): string {
  return cardId.replace(/_\d+$/, "");
}

export function isCat(type: string): boolean {
  return type.startsWith("CAT_");
}

/** Nhận loại lá ("CAT_1") hoặc id lá ("CAT_1_01"); loại lá có thể đã kết thúc bằng số nên thử khớp trực tiếp trước. */
export function cardName(typeOrId: string): string {
  return CARD_NAMES[typeOrId] ?? CARD_NAMES[cardType(typeOrId)] ?? typeOrId;
}

/** Biến thể hình được chọn cố định theo số thứ tự lá, nên mọi người thấy cùng một hình. */
export function cardImage(cardId: string): string | null {
  const type = cardType(cardId);
  if (isCat(type)) {
    const file = CAT_ART[type];
    return file ? `${BASE}/non-skill-card/${encodeURIComponent(file)}` : null;
  }
  const art = ART[type];
  if (!art) return null;
  const number = Number(cardId.match(/_(\d+)$/)?.[1] ?? 1);
  const file = art.files[(number - 1) % art.files.length];
  return `${BASE}/${encodeURIComponent(art.dir)}/${encodeURIComponent(file)}`;
}

export function sortHand(hand: string[]): string[] {
  const rank = (id: string) => {
    const index = TYPE_ORDER.indexOf(cardType(id));
    return index === -1 ? TYPE_ORDER.length : index;
  };
  return [...hand].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Các loại lá có thể gọi tên khi đánh bộ ba (không gồm Exploding Kitten). */
export const NAMEABLE_TYPES = TYPE_ORDER.filter(
  (t) => t !== "EXPLODING_KITTEN",
);

/** Lá đánh được một mình trong lượt (khớp BE Rules::PLAYABLE). */
export const SOLO_PLAYABLE = [
  "ATTACK",
  "SKIP",
  "FAVOR",
  "SHUFFLE",
  "SEE_THE_FUTURE",
];
