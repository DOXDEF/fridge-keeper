/**
 * lib/catalog.js
 * ------------------------------------------------------------
 * 앱 전체에서 쓰는 "고정 데이터(카탈로그)" 모음.
 *
 *  1) ZONES       : 냉장고 안의 보관 위치 (냉동실/선반/채소칸/도어포켓/실온)
 *  2) CATEGORIES  : 음식 카테고리 + 카테고리별 "기본 유통기한 프리셋"
 *  3) PRODUCE     : 채소·과일별 "보관 방법 가이드" (보관법마다 소비기한이 다름)
 *
 * PRODUCE 는 서버 시작 시 database.js 가 DB 테이블(produce_guides,
 * storage_methods)에 넣는다. food_items.method_id 가 storage_methods.id 를
 * 외래키로 참조하기 때문에 DB 에 들어가 있어야 한다.
 *
 * ※ 기한 값은 널리 알려진 가정용 보관 팁을 바탕으로 정리한 "대략적인 참고값"이다.
 *   식품의 상태, 구매 시점의 신선도, 냉장고 온도에 따라 달라질 수 있다.
 */

/**
 * 보관 위치(zone).
 *  temp : 온도 그룹. 카테고리 프리셋은 zone 이 아니라 온도 그룹 단위로 기한을 정한다.
 *         (선반·채소칸·도어포켓은 모두 "냉장" 이므로 같은 기본 기한을 쓴다)
 */
const ZONES = {
  freezer: { temp: 'freezer', emoji: '🧊' },
  shelf: { temp: 'fridge', emoji: '🥡' },
  crisper: { temp: 'fridge', emoji: '🥬' },
  door: { temp: 'fridge', emoji: '🧃' },
  pantry: { temp: 'pantry', emoji: '🧺' },
};
const ZONE_KEYS = Object.keys(ZONES);

/**
 * 음식 카테고리.
 *  defaultZone : 음식을 추가할 때 카테고리를 고르면 자동으로 선택되는 보관 위치
 *  days        : 온도 그룹별 기본 유통기한(일). 값이 없으면 "그 온도에선 보관 비추천"
 *                → 이 경우 서버는 기한을 자동으로 채우지 않고 사용자 입력을 요구한다.
 */
const CATEGORIES = {
  vegetable: { emoji: '🥬', defaultZone: 'crisper', days: { fridge: 7, freezer: 30, pantry: 3 } },
  fruit: { emoji: '🍎', defaultZone: 'crisper', days: { fridge: 7, freezer: 60, pantry: 4 } },
  meat: { emoji: '🥩', defaultZone: 'shelf', days: { fridge: 3, freezer: 90 } },
  seafood: { emoji: '🐟', defaultZone: 'shelf', days: { fridge: 2, freezer: 60 } },
  dairy: { emoji: '🥛', defaultZone: 'door', days: { fridge: 7 } },
  egg: { emoji: '🥚', defaultZone: 'door', days: { fridge: 21 } },
  tofu: { emoji: '🫘', defaultZone: 'shelf', days: { fridge: 5, freezer: 30 } },
  sidedish: { emoji: '🍱', defaultZone: 'shelf', days: { fridge: 5, freezer: 30 } },
  beverage: { emoji: '🧃', defaultZone: 'door', days: { fridge: 5, pantry: 30 } },
  sauce: { emoji: '🧂', defaultZone: 'door', days: { fridge: 90, pantry: 180 } },
  frozen: { emoji: '🍤', defaultZone: 'freezer', days: { freezer: 90, fridge: 2 } },
  bakery: { emoji: '🍞', defaultZone: 'pantry', days: { pantry: 3, fridge: 5, freezer: 30 } },
  etc: { emoji: '📦', defaultZone: 'shelf', days: { fridge: 7, freezer: 30, pantry: 14 } },
};
const CATEGORY_KEYS = Object.keys(CATEGORIES);

/**
 * 채소·과일 보관 가이드.
 *  key      : 내부 식별자
 *  aliases  : 사용자가 입력한 음식 이름과 비교할 키워드들 (공백 제거·소문자로 비교)
 *             "팽이버섯" 처럼 키워드를 "포함"하는 이름도 매칭된다 (가장 긴 키워드 우선).
 *  tip      : 보관 시 공통 주의사항
 *  methods  : 보관 방법 목록. rec=true 는 "가장 대중적인(추천) 방법".
 *             zone 은 그 방법을 고르면 자동으로 선택되는 보관 위치.
 */
const PRODUCE = [
  {
    key: 'apple', ko: '사과', en: 'Apple', category: 'fruit', aliases: ['사과', 'apple'],
    tip_ko: '에틸렌 가스를 많이 내보내 다른 과일·채소를 빨리 익게 하므로 따로 보관하세요.',
    tip_en: 'Apples release a lot of ethylene gas, which ripens other produce faster. Keep them apart.',
    methods: [
      { zone: 'crisper', days: 30, rec: true, t_ko: '냉장 (하나씩 감싸기)', t_en: 'Fridge (wrapped one by one)',
        how_ko: '하나씩 키친타월이나 신문지로 감싼 뒤 비닐봉지에 넣어 채소칸에 보관해요.',
        how_en: 'Wrap each apple in a paper towel or newspaper, put them in a plastic bag and keep in the crisper.' },
      { zone: 'pantry', days: 7, rec: false, t_ko: '실온 (서늘한 곳)', t_en: 'Room temp (cool place)',
        how_ko: '직사광선이 들지 않고 통풍이 잘 되는 서늘한 곳에 둬요.',
        how_en: 'Keep in a cool, airy place away from direct sunlight.' },
    ],
  },
  {
    key: 'banana', ko: '바나나', en: 'Banana', category: 'fruit', aliases: ['바나나', 'banana'],
    tip_ko: '차가운 곳에 두면 껍질은 검게 변하지만 과육은 멀쩡해요.',
    tip_en: 'In the cold the peel turns black, but the fruit inside stays fine.',
    methods: [
      { zone: 'pantry', days: 4, rec: true, t_ko: '실온 (걸어서)', t_en: 'Room temp (hanging)',
        how_ko: '바나나 걸이에 걸거나 꼭지 부분을 랩으로 감싸 실온에 둬요.',
        how_en: 'Hang them on a banana hook or wrap the stems in cling film and keep at room temperature.' },
      { zone: 'crisper', days: 7, rec: false, t_ko: '냉장 (다 익은 뒤)', t_en: 'Fridge (once ripe)',
        how_ko: '노랗게 다 익은 뒤 신문지로 감싸 냉장해요.',
        how_en: 'Once fully yellow, wrap in newspaper and refrigerate.' },
      { zone: 'freezer', days: 60, rec: false, t_ko: '냉동 (껍질 벗겨서)', t_en: 'Freezer (peeled)',
        how_ko: '껍질을 벗겨 한입 크기로 잘라 지퍼백에 넣어 얼려요. 스무디용으로 좋아요.',
        how_en: 'Peel, cut into chunks and freeze in a zip bag. Great for smoothies.' },
    ],
  },
  {
    key: 'strawberry', ko: '딸기', en: 'Strawberry', category: 'fruit', aliases: ['딸기', 'strawberry', 'strawberries'],
    tip_ko: '물에 닿으면 금방 무르니 먹기 직전에 씻으세요.',
    tip_en: 'Water makes them go soft quickly, so wash right before eating.',
    methods: [
      { zone: 'crisper', days: 3, rec: true, t_ko: '냉장 (씻지 않고 한 겹으로)', t_en: 'Fridge (unwashed, single layer)',
        how_ko: '씻지 않은 채 키친타월을 깐 밀폐용기에 겹치지 않게 펼쳐 냉장해요.',
        how_en: 'Spread unwashed berries in a single layer in a container lined with paper towel.' },
      { zone: 'freezer', days: 90, rec: false, t_ko: '냉동 (꼭지 떼고)', t_en: 'Freezer (hulled)',
        how_ko: '꼭지를 떼고 씻어 물기를 완전히 말린 뒤 펼쳐 얼리고 지퍼백에 옮겨요.',
        how_en: 'Hull, wash and dry completely, freeze spread out, then move to a zip bag.' },
    ],
  },
  {
    key: 'tomato', ko: '토마토', en: 'Tomato', category: 'vegetable', aliases: ['토마토', '방울토마토', 'tomato', 'tomatoes'],
    tip_ko: '덜 익었을 땐 실온에서 후숙하고, 다 익은 뒤에 냉장하세요.',
    tip_en: 'Ripen at room temperature first, refrigerate only once ripe.',
    methods: [
      { zone: 'pantry', days: 5, rec: true, t_ko: '실온 (꼭지가 아래로)', t_en: 'Room temp (stem side down)',
        how_ko: '꼭지가 아래로 가게 놓고 서늘한 실온에서 익혀요.',
        how_en: 'Place stem side down in a cool spot at room temperature.' },
      { zone: 'crisper', days: 7, rec: false, t_ko: '냉장 (다 익은 뒤)', t_en: 'Fridge (once ripe)',
        how_ko: '빨갛게 다 익은 토마토는 비닐에 넣어 채소칸에 보관해요.',
        how_en: 'Put fully ripe tomatoes in a bag in the crisper.' },
    ],
  },
  {
    key: 'grape', ko: '포도', en: 'Grape', category: 'fruit', aliases: ['포도', '샤인머스캣', 'grape', 'grapes'],
    tip_ko: '하얀 가루(과분)는 자연스러운 보호막이라 보관 전엔 씻지 마세요.',
    tip_en: 'The white bloom protects the fruit, so do not wash before storing.',
    methods: [
      { zone: 'crisper', days: 7, rec: true, t_ko: '냉장 (송이째)', t_en: 'Fridge (whole bunch)',
        how_ko: '씻지 않고 송이째 키친타월로 감싸 비닐에 넣어 냉장해요.',
        how_en: 'Wrap the unwashed bunch in paper towel, put in a bag and refrigerate.' },
      { zone: 'freezer', days: 60, rec: false, t_ko: '냉동 (알알이)', t_en: 'Freezer (single grapes)',
        how_ko: '알을 떼어 씻고 물기를 없앤 뒤 지퍼백에 넣어 얼려요.',
        how_en: 'Pick off the grapes, wash, dry and freeze in a zip bag.' },
    ],
  },
  {
    key: 'mandarin', ko: '귤', en: 'Mandarin', category: 'fruit', aliases: ['귤', '감귤', '한라봉', 'mandarin', 'tangerine'],
    tip_ko: '상한 귤은 바로 골라내야 옆 귤까지 번지지 않아요.',
    tip_en: 'Remove any spoiled one right away so mould does not spread.',
    methods: [
      { zone: 'pantry', days: 14, rec: true, t_ko: '실온 (펼쳐서)', t_en: 'Room temp (spread out)',
        how_ko: '상자에서 꺼내 서로 닿지 않게 펼쳐 서늘하고 통풍되는 곳에 둬요.',
        how_en: 'Take them out of the box and spread them so they do not touch, in a cool airy place.' },
      { zone: 'crisper', days: 21, rec: false, t_ko: '냉장 (하나씩 감싸기)', t_en: 'Fridge (wrapped)',
        how_ko: '하나씩 키친타월로 감싸 채소칸에 넣어요.',
        how_en: 'Wrap each in paper towel and keep in the crisper.' },
    ],
  },
  {
    key: 'peach', ko: '복숭아', en: 'Peach', category: 'fruit', aliases: ['복숭아', '천도복숭아', 'peach'],
    tip_ko: '눌리면 금방 상하니 겹쳐 두지 마세요.',
    tip_en: 'Bruises quickly, so do not stack them.',
    methods: [
      { zone: 'pantry', days: 2, rec: true, t_ko: '실온 (후숙)', t_en: 'Room temp (ripening)',
        how_ko: '딱딱한 복숭아는 꼭지가 아래로 가게 놓고 실온에서 익혀요.',
        how_en: 'Ripen firm peaches stem side down at room temperature.' },
      { zone: 'crisper', days: 5, rec: false, t_ko: '냉장 (익은 뒤)', t_en: 'Fridge (once ripe)',
        how_ko: '하나씩 키친타월로 감싸 냉장하고, 먹기 1~2시간 전에 꺼내요.',
        how_en: 'Wrap each and refrigerate; take out 1–2 hours before eating.' },
    ],
  },
  {
    key: 'avocado', ko: '아보카도', en: 'Avocado', category: 'fruit', aliases: ['아보카도', 'avocado'],
    tip_ko: '껍질이 짙은 갈색이 되고 살짝 눌리면 먹기 좋게 익은 거예요.',
    tip_en: 'It is ripe when the skin turns dark and yields to gentle pressure.',
    methods: [
      { zone: 'pantry', days: 4, rec: true, t_ko: '실온 (후숙)', t_en: 'Room temp (ripening)',
        how_ko: '초록색일 땐 종이봉투에 넣어 실온에서 익혀요.',
        how_en: 'While green, ripen in a paper bag at room temperature.' },
      { zone: 'crisper', days: 4, rec: false, t_ko: '냉장 (익은 뒤)', t_en: 'Fridge (once ripe)',
        how_ko: '다 익은 아보카도는 냉장해서 더 익는 걸 늦춰요.',
        how_en: 'Refrigerate once ripe to slow further ripening.' },
    ],
  },
  {
    key: 'lettuce', ko: '상추', en: 'Lettuce', category: 'vegetable', aliases: ['상추', '양상추', '로메인', 'lettuce'],
    tip_ko: '물기가 많으면 금방 짓물러요.',
    tip_en: 'Too much moisture makes it wilt and rot quickly.',
    methods: [
      { zone: 'crisper', days: 5, rec: true, t_ko: '냉장 (키친타월로 감싸기)', t_en: 'Fridge (in paper towel)',
        how_ko: '씻지 않고 살짝 적신 키친타월로 감싸 밀폐용기에 넣어 채소칸에 보관해요.',
        how_en: 'Wrap unwashed leaves in a slightly damp paper towel and keep in a container in the crisper.' },
    ],
  },
  {
    key: 'spinach', ko: '시금치', en: 'Spinach', category: 'vegetable', aliases: ['시금치', 'spinach'],
    tip_ko: '잎채소는 눕히는 것보다 세워 두는 게 더 오래가요.',
    tip_en: 'Leafy greens last longer standing upright.',
    methods: [
      { zone: 'crisper', days: 4, rec: true, t_ko: '냉장 (세워서)', t_en: 'Fridge (upright)',
        how_ko: '뿌리 쪽을 아래로 세워 비닐에 넣고 채소칸에 보관해요.',
        how_en: 'Stand it root side down in a bag in the crisper.' },
      { zone: 'freezer', days: 30, rec: false, t_ko: '냉동 (데쳐서)', t_en: 'Freezer (blanched)',
        how_ko: '살짝 데쳐 물기를 꼭 짠 뒤 한 번 먹을 만큼 나눠 얼려요.',
        how_en: 'Blanch, squeeze out the water and freeze in single portions.' },
    ],
  },
  {
    key: 'greenonion', ko: '대파', en: 'Green onion', category: 'vegetable', aliases: ['대파', '쪽파', '흙대파', 'greenonion', 'scallion', 'leek'],
    tip_ko: '한 번에 다 못 쓸 것 같으면 처음부터 썰어서 얼려 두면 편해요.',
    tip_en: 'If you will not use it all, chop and freeze some right away.',
    methods: [
      { zone: 'crisper', days: 14, rec: true, t_ko: '냉장 (손질 후)', t_en: 'Fridge (trimmed)',
        how_ko: '뿌리를 자르고 씻어 물기를 말린 뒤 길이에 맞게 잘라 키친타월을 깐 밀폐용기에 넣어요.',
        how_en: 'Trim the roots, wash and dry, cut to length and store in a container lined with paper towel.' },
      { zone: 'freezer', days: 60, rec: false, t_ko: '냉동 (송송 썰어서)', t_en: 'Freezer (chopped)',
        how_ko: '송송 썰어 물기를 없앤 뒤 지퍼백에 넣어 얼려요.',
        how_en: 'Chop, dry and freeze in a zip bag.' },
      { zone: 'pantry', days: 7, rec: false, t_ko: '실온 (흙대파)', t_en: 'Room temp (with soil)',
        how_ko: '흙이 묻은 채 신문지로 싸서 서늘한 곳에 세워 둬요.',
        how_en: 'Wrap unwashed in newspaper and stand it in a cool place.' },
    ],
  },
  {
    key: 'onion', ko: '양파', en: 'Onion', category: 'vegetable', aliases: ['양파', 'onion', 'onions'],
    tip_ko: '감자와 같이 두면 서로 빨리 상해요.',
    tip_en: 'Keep away from potatoes; they spoil each other faster.',
    methods: [
      { zone: 'pantry', days: 30, rec: true, t_ko: '실온 (망에 걸어서)', t_en: 'Room temp (in a mesh bag)',
        how_ko: '망이나 스타킹에 넣어 통풍이 잘 되는 서늘한 곳에 걸어 둬요.',
        how_en: 'Hang in a mesh bag in a cool, airy place.' },
      { zone: 'crisper', days: 14, rec: false, t_ko: '냉장 (껍질 벗긴 것)', t_en: 'Fridge (peeled)',
        how_ko: '껍질을 벗긴 양파는 하나씩 랩으로 감싸 냉장해요.',
        how_en: 'Wrap peeled onions individually in cling film and refrigerate.' },
      { zone: 'freezer', days: 60, rec: false, t_ko: '냉동 (다져서)', t_en: 'Freezer (chopped)',
        how_ko: '다지거나 채 썰어 지퍼백에 얇게 펴서 얼려요.',
        how_en: 'Chop or slice, spread thin in a zip bag and freeze.' },
    ],
  },
  {
    key: 'potato', ko: '감자', en: 'Potato', category: 'vegetable', aliases: ['감자', 'potato', 'potatoes'],
    tip_ko: '냉장하면 전분이 당으로 바뀌어 맛이 변해요. 싹과 초록색 부분은 꼭 도려내세요.',
    tip_en: 'The fridge turns starch into sugar. Always cut away sprouts and green parts.',
    methods: [
      { zone: 'pantry', days: 30, rec: true, t_ko: '실온 (어두운 곳)', t_en: 'Room temp (dark place)',
        how_ko: '종이봉투나 상자에 담아 빛이 들지 않는 서늘한 곳에 둬요. 사과 한 개를 같이 넣으면 싹이 덜 나요.',
        how_en: 'Keep in a paper bag or box in a cool dark place. An apple in the bag slows sprouting.' },
    ],
  },
  {
    key: 'sweetpotato', ko: '고구마', en: 'Sweet potato', category: 'vegetable', aliases: ['고구마', 'sweetpotato'],
    tip_ko: '냉장고에 넣으면 냉해를 입어 쉽게 상해요.',
    tip_en: 'Cold damages sweet potatoes, so avoid the fridge.',
    methods: [
      { zone: 'pantry', days: 21, rec: true, t_ko: '실온 (신문지로 감싸기)', t_en: 'Room temp (in newspaper)',
        how_ko: '하나씩 신문지로 감싸 10~15℃ 정도의 서늘한 곳에 둬요.',
        how_en: 'Wrap each in newspaper and keep around 10–15°C.' },
    ],
  },
  {
    key: 'carrot', ko: '당근', en: 'Carrot', category: 'vegetable', aliases: ['당근', 'carrot', 'carrots'],
    tip_ko: '물기가 닿으면 금방 물러지니 씻지 않은 채 보관하세요.',
    tip_en: 'Moisture makes them soft, so store unwashed.',
    methods: [
      { zone: 'crisper', days: 21, rec: true, t_ko: '냉장 (세워서)', t_en: 'Fridge (upright)',
        how_ko: '흙을 털고 키친타월로 감싸 비닐에 넣어 세워서 보관해요.',
        how_en: 'Brush off soil, wrap in paper towel, bag and store upright.' },
      { zone: 'freezer', days: 60, rec: false, t_ko: '냉동 (썰어서)', t_en: 'Freezer (cut)',
        how_ko: '쓸 모양대로 썰어 지퍼백에 넣어 얼려요.',
        how_en: 'Cut as needed and freeze in a zip bag.' },
    ],
  },
  {
    key: 'cucumber', ko: '오이', en: 'Cucumber', category: 'vegetable', aliases: ['오이', 'cucumber'],
    tip_ko: '너무 찬 곳에 두면 오히려 물러질 수 있어 채소칸이 좋아요.',
    tip_en: 'Too cold makes it mushy; the crisper is best.',
    methods: [
      { zone: 'crisper', days: 7, rec: true, t_ko: '냉장 (세워서)', t_en: 'Fridge (upright)',
        how_ko: '하나씩 키친타월로 감싸 꼭지 쪽이 위로 오게 세워서 보관해요.',
        how_en: 'Wrap each in paper towel and store standing, stem end up.' },
    ],
  },
  {
    key: 'zucchini', ko: '애호박', en: 'Zucchini', category: 'vegetable', aliases: ['애호박', 'zucchini'],
    tip_ko: '자른 단면은 랩으로 꼭 감싸야 마르지 않아요.',
    tip_en: 'Cover cut ends tightly with cling film.',
    methods: [
      { zone: 'crisper', days: 7, rec: true, t_ko: '냉장 (랩으로 감싸기)', t_en: 'Fridge (wrapped)',
        how_ko: '랩이나 키친타월로 감싸 채소칸에 보관해요.',
        how_en: 'Wrap in cling film or paper towel and keep in the crisper.' },
    ],
  },
  {
    key: 'broccoli', ko: '브로콜리', en: 'Broccoli', category: 'vegetable', aliases: ['브로콜리', 'broccoli'],
    tip_ko: '꽃봉오리가 노랗게 변하기 시작하면 빨리 드세요.',
    tip_en: 'Eat soon once the florets start turning yellow.',
    methods: [
      { zone: 'crisper', days: 5, rec: true, t_ko: '냉장 (줄기를 아래로)', t_en: 'Fridge (stem down)',
        how_ko: '씻지 않고 비닐에 넣어 줄기가 아래로 가게 세워 보관해요.',
        how_en: 'Bag unwashed and store stem side down.' },
      { zone: 'freezer', days: 60, rec: false, t_ko: '냉동 (데쳐서)', t_en: 'Freezer (blanched)',
        how_ko: '송이별로 잘라 살짝 데치고 식힌 뒤 얼려요.',
        how_en: 'Cut into florets, blanch, cool and freeze.' },
    ],
  },
  {
    key: 'cabbage', ko: '양배추', en: 'Cabbage', category: 'vegetable', aliases: ['양배추', 'cabbage'],
    tip_ko: '심에서부터 상하기 시작하니 심을 먼저 도려내세요.',
    tip_en: 'Spoiling starts at the core, so cut it out first.',
    methods: [
      { zone: 'crisper', days: 14, rec: true, t_ko: '냉장 (심 제거)', t_en: 'Fridge (core removed)',
        how_ko: '심을 도려내고 그 자리에 젖은 키친타월을 채운 뒤 랩으로 감싸 채소칸에 넣어요.',
        how_en: 'Cut out the core, fill the hole with damp paper towel, wrap and keep in the crisper.' },
    ],
  },
  {
    key: 'garlic', ko: '마늘', en: 'Garlic', category: 'vegetable', aliases: ['마늘', '깐마늘', '다진마늘', 'garlic'],
    tip_ko: '깐마늘은 물기가 닿으면 금방 곰팡이가 생겨요.',
    tip_en: 'Peeled cloves go mouldy fast if wet.',
    methods: [
      { zone: 'crisper', days: 14, rec: true, t_ko: '냉장 (깐마늘)', t_en: 'Fridge (peeled cloves)',
        how_ko: '물기 없이 키친타월을 깐 밀폐용기에 담아 냉장해요.',
        how_en: 'Keep dry in a container lined with paper towel.' },
      { zone: 'pantry', days: 30, rec: false, t_ko: '실온 (통마늘)', t_en: 'Room temp (whole bulbs)',
        how_ko: '통마늘은 망에 넣어 통풍이 잘 되는 서늘한 곳에 걸어 둬요.',
        how_en: 'Hang whole bulbs in a mesh bag in a cool airy place.' },
      { zone: 'freezer', days: 90, rec: false, t_ko: '냉동 (다져서)', t_en: 'Freezer (minced)',
        how_ko: '다진 마늘을 지퍼백에 얇게 펴고 칸을 나눠 얼리면 조금씩 떼어 쓰기 좋아요.',
        how_en: 'Spread minced garlic thin in a zip bag, score into squares and freeze.' },
    ],
  },
  {
    key: 'mushroom', ko: '버섯', en: 'Mushroom', category: 'vegetable', aliases: ['버섯', 'mushroom', 'mushrooms'],
    tip_ko: '물에 씻으면 금방 물러지니 요리 직전에 손질하세요.',
    tip_en: 'Washing makes them slimy; clean just before cooking.',
    methods: [
      { zone: 'crisper', days: 5, rec: true, t_ko: '냉장 (종이로 감싸기)', t_en: 'Fridge (in paper)',
        how_ko: '씻지 않고 키친타월이나 종이봉투에 싸서 채소칸에 넣어요.',
        how_en: 'Keep unwashed in paper towel or a paper bag in the crisper.' },
      { zone: 'freezer', days: 30, rec: false, t_ko: '냉동 (손질 후)', t_en: 'Freezer (prepped)',
        how_ko: '밑동을 자르고 먹기 좋게 찢어 지퍼백에 넣어 얼려요.',
        how_en: 'Trim, tear into pieces and freeze in a zip bag.' },
    ],
  },
  {
    key: 'perilla', ko: '깻잎', en: 'Perilla leaf', category: 'vegetable', aliases: ['깻잎', 'perilla'],
    tip_ko: '잎이 마르면 금방 시들어요.',
    tip_en: 'Leaves wilt quickly once they dry out.',
    methods: [
      { zone: 'crisper', days: 7, rec: true, t_ko: '냉장 (줄기 감싸 세우기)', t_en: 'Fridge (stems wrapped, upright)',
        how_ko: '줄기 쪽을 젖은 키친타월로 감싸 밀폐용기에 세워서 보관해요.',
        how_en: 'Wrap the stems in damp paper towel and stand upright in a container.' },
    ],
  },
  {
    key: 'chili', ko: '고추', en: 'Chili pepper', category: 'vegetable', aliases: ['고추', '청양고추', '풋고추', 'chili', 'chilipepper'],
    tip_ko: '꼭지를 떼면 그 자리부터 상하니 꼭지째 보관하세요.',
    tip_en: 'Keep the stems on; they spoil from where the stem is removed.',
    methods: [
      { zone: 'crisper', days: 14, rec: true, t_ko: '냉장 (꼭지째)', t_en: 'Fridge (stems on)',
        how_ko: '꼭지째 키친타월을 깐 밀폐용기에 넣어 냉장해요.',
        how_en: 'Keep with stems in a container lined with paper towel.' },
      { zone: 'freezer', days: 90, rec: false, t_ko: '냉동 (썰어서)', t_en: 'Freezer (sliced)',
        how_ko: '어슷 썰어 지퍼백에 넣어 얼리면 찌개에 바로 넣기 좋아요.',
        how_en: 'Slice and freeze in a zip bag, ready for stews.' },
    ],
  },
];

module.exports = { ZONES, ZONE_KEYS, CATEGORIES, CATEGORY_KEYS, PRODUCE };
