/** Plochá kreslená postava (poprsí) ve stylu Posilky: černé obrysy, oranžová. viewBox 100 × 100. */
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { DEFAULT_LOOK, type Look } from '@/lib/avatar';

const INK = '#111111';
const ORANGE = '#FF5A1F';
const GOLD = '#E8B923';
const SW = 2.4;

const SKIN: Record<string, string> = {
  skin_1: '#F7DCC8', skin_2: '#EDC29F', skin_3: '#D9A379', skin_4: '#B97E55', skin_5: '#8E5A3A', skin_6: '#5C3A26',
};
const HAIR: Record<string, string> = {
  hc_black: '#1C1C1C', hc_brown: '#5A3A22', hc_auburn: '#8B4A2B', hc_blond: '#E5C16A', hc_red: '#C8552A', hc_grey: '#A3A3A3',
  hc_blue: '#3A7BD5', hc_pink: '#F06AA8', hc_green: '#3FB56B', hc_orange: ORANGE,
};
export const skinColor = (k: string) => SKIN[k] ?? SKIN.skin_2;
export const hairColor = (k: string) => HAIR[k] ?? HAIR.hc_brown;

const BODY = 'M12 101 C12 84 26 75 50 75 C74 75 88 84 88 101 Z';

function Background({ k }: { k: string }) {
  switch (k) {
    case 'bg_white': return <Rect width={100} height={100} fill="#FFFFFF" />;
    case 'bg_orange': return <Rect width={100} height={100} fill={ORANGE} />;
    case 'bg_stripes': return (
      <G>
        <Rect width={100} height={100} fill="#E4E6EA" />
        {[-60, -30, 0, 30, 60, 90].map(x => <Path key={x} d={`M${x} 100 L${x + 40} 0 L${x + 52} 0 L${x + 12} 100 Z`} fill={ORANGE} opacity={0.85} />)}
      </G>
    );
    case 'bg_gym': return (
      <G>
        <Rect width={100} height={100} fill="#D5D9DF" />
        {[[6, 14], [70, 10], [10, 60], [74, 56]].map(([x, y], i) => (
          <G key={i} opacity={0.55}>
            <Rect x={x} y={y + 3} width={20} height={3} fill="#9AA1AB" />
            <Rect x={x} y={y} width={4} height={9} fill="#7D848E" /><Rect x={x + 16} y={y} width={4} height={9} fill="#7D848E" />
          </G>
        ))}
      </G>
    );
    case 'bg_sunset': return (
      <G>
        <Defs><LinearGradient id="avSunset" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#6E2C8C" /><Stop offset="0.55" stopColor={ORANGE} /><Stop offset="1" stopColor="#FFC35A" />
        </LinearGradient></Defs>
        <Rect width={100} height={100} fill="url(#avSunset)" />
        <Circle cx={80} cy={70} r={14} fill="#FFD27A" opacity={0.9} />
      </G>
    );
    case 'bg_night': return (
      <G>
        <Rect width={100} height={100} fill="#1C2340" />
        {[[12, 14], [26, 30], [80, 22], [88, 48], [8, 52], [64, 8], [40, 10]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={1.3} fill="#FFFFFF" />)}
        <Circle cx={82} cy={14} r={7} fill="#F5E6A8" /><Circle cx={85} cy={12} r={6} fill="#1C2340" />
      </G>
    );
    case 'bg_fire': return (
      <G>
        <Defs><LinearGradient id="avFire" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#B3200E" /><Stop offset="0.5" stopColor={ORANGE} /><Stop offset="1" stopColor="#FFD23F" />
        </LinearGradient></Defs>
        <Rect width={100} height={100} fill="url(#avFire)" />
        <Path d="M0 100 L0 70 C6 78 8 60 14 56 C14 68 20 70 22 62 C26 72 30 74 30 100 Z" fill="#FFD23F" opacity={0.85} />
        <Path d="M100 100 L100 66 C94 74 92 56 86 52 C86 64 80 66 78 58 C74 68 70 72 70 100 Z" fill="#FFD23F" opacity={0.85} />
      </G>
    );
    case 'bg_gold': return (
      <G>
        <Defs><LinearGradient id="avGold" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE9A0" /><Stop offset="1" stopColor="#C9930E" />
        </LinearGradient></Defs>
        <Rect width={100} height={100} fill="url(#avGold)" />
        {[0, 45, 90, 135].map(a => (
          <Path key={a} d="M50 46 L46 -20 L54 -20 Z" fill="#FFFFFF" opacity={0.25} transform={`rotate(${a} 50 46)`} />
        ))}
        {[180, 225, 270, 315].map(a => (
          <Path key={a} d="M50 46 L46 -20 L54 -20 Z" fill="#FFFFFF" opacity={0.25} transform={`rotate(${a} 50 46)`} />
        ))}
      </G>
    );
    // ---------- strom dovedností ----------
    case 'bg_str': return (
      <G>
        <Rect width={100} height={100} fill="#2B2B2B" />
        <Rect x={0} y={47} width={100} height={4} fill="#8A8A8A" />
        {[4, 88].map(x => <Rect key={x} x={x} y={22} width={8} height={54} rx={2} fill="#D7263D" stroke={INK} strokeWidth={1.5} />)}
        {[-2, 96].map(x => <Rect key={x} x={x} y={32} width={6} height={34} rx={2} fill="#D7263D" stroke={INK} strokeWidth={1.5} />)}
      </G>
    );
    case 'bg_end': return (
      <G>
        <Rect width={100} height={100} fill="#C4452C" />
        {[30, 48, 66, 84].map(y => <Path key={y} d={`M-10 ${y + 20} Q50 ${y - 18} 110 ${y + 20}`} fill="none" stroke="#FFFFFF" strokeWidth={1.6} opacity={0.85} />)}
      </G>
    );
    case 'bg_dis': return (
      <G>
        <Rect width={100} height={100} fill="#E9E4FF" />
        {[0, 1, 2, 3, 4, 5, 6].flatMap(r => [0, 1, 2, 3, 4, 5, 6].map(c => (
          <Rect key={`${r}-${c}`} x={3 + c * 14} y={3 + r * 14} width={10} height={10} fill={(r * 7 + c) % 3 ? '#C9BFFF' : '#6C5CE7'} />
        )))}
      </G>
    );
    case 'bg_nut': return (
      <G>
        <Rect width={100} height={100} fill="#DFF3E2" />
        {[[10, 14], [86, 18], [14, 70], [88, 66], [50, 8]].map(([x, y]) => (
          <G key={`${x}`}>
            <Circle cx={x} cy={y} r={6} fill="#E63946" stroke={INK} strokeWidth={1.2} />
            <Path d={`M${x} ${y - 6} Q${x + 4} ${y - 12} ${x + 7} ${y - 9} Q${x + 3} ${y - 6} ${x} ${y - 6} Z`} fill="#2FA84F" stroke={INK} strokeWidth={1} />
          </G>
        ))}
      </G>
    );
    case 'bg_con': return (
      <G>
        <Defs><LinearGradient id="avCon" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor={ORANGE} /><Stop offset="1" stopColor="#FFB347" />
        </LinearGradient></Defs>
        <Rect width={100} height={100} fill="url(#avCon)" />
        {[0, 22, 44, 66, 88].map(y => <Path key={y} d={`M0 ${y + 18} L50 ${y} L100 ${y + 18}`} fill="none" stroke="#FFFFFF" strokeWidth={4} opacity={0.35} />)}
      </G>
    );
    default: return <Rect width={100} height={100} fill="#E4E6EA" />;
  }
}

function Top({ k, skin }: { k: string; skin: string }) {
  const body = (fill: string) => <Path d={BODY} fill={fill} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />;
  switch (k) {
    case 'top_white': return <G>{body('#FFFFFF')}<Path d="M42 75.5 Q50 83 58 75.5" fill="none" stroke={INK} strokeWidth={2} /></G>;
    case 'top_tank': return (
      <G>
        {body(skin)}
        <Path d="M28 101 C28 89 34 80 39 76.5 L43 76.5 Q50 86 57 76.5 L61 76.5 C66 80 72 89 72 101 Z" fill="#262626" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      </G>
    );
    case 'top_hoodie': return (
      <G>
        {body(ORANGE)}
        <Path d="M35 79 C36 70 44 71 50 76 C56 71 64 70 65 79 C60 76 55 77 50 81 C45 77 40 76 35 79 Z" fill="#D94815" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M46.5 81 L46.5 91 M53.5 81 L53.5 91" stroke={INK} strokeWidth={1.8} />
      </G>
    );
    case 'top_jacket': return (
      <G>
        {body('#2E5AAC')}
        <Path d="M50 77 L50 101" stroke={INK} strokeWidth={1.8} />
        <Path d="M42 75 L50 84 L58 75" fill="#1F3F7A" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M22 92 L30 86 M78 92 L70 86" stroke="#FFFFFF" strokeWidth={2.2} />
      </G>
    );
    case 'top_jersey': return (
      <G>
        {body(ORANGE)}
        <Path d="M42.5 75 L50 85 L57.5 75" fill={skin} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <SvgText x={50} y={99} fontSize={14} fontWeight="bold" fill={INK} textAnchor="middle">7</SvgText>
      </G>
    );
    case 'top_kimono': return (
      <G>
        {body('#FAFAFA')}
        <Path d="M41 75 L58 101 M59 75 L47 93" stroke={INK} strokeWidth={2.2} />
        <Path d="M41 75 L50 88 L59 75" fill={skin} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
      </G>
    );
    case 'top_posilka': return (
      <G>
        {body('#1E1E1E')}
        <Path d="M42 75.5 Q50 83 58 75.5" fill="none" stroke={ORANGE} strokeWidth={2.2} />
        <Circle cx={50} cy={92} r={6.5} fill={ORANGE} stroke={INK} strokeWidth={1.4} />
        <SvgText x={50} y={96} fontSize={10} fontWeight="bold" fill={INK} textAnchor="middle">P</SvgText>
      </G>
    );
    case 'top_gold': return (
      <G>
        {body(GOLD)}
        <Path d="M42.5 75 L50 85 L57.5 75" fill={skin} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M24 101 L34 80 M30 101 L38 82" stroke="#FFF3C4" strokeWidth={2.4} />
        <SvgText x={50} y={99} fontSize={12} fontWeight="bold" fill={INK} textAnchor="middle">1</SvgText>
      </G>
    );
    case 'top_str': return (
      <G>
        {body(skin)}
        <Path d="M27 101 C27 89 33 80 38 76.5 L42.5 76.5 Q50 90 57.5 76.5 L62 76.5 C67 80 73 89 73 101 Z" fill="#D7263D" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <Rect x={30} y={94} width={40} height={7} fill="#262626" stroke={INK} strokeWidth={1.6} />
        <Rect x={46} y={94.5} width={8} height={6} fill={GOLD} stroke={INK} strokeWidth={1.2} />
      </G>
    );
    case 'top_end': return (
      <G>
        {body('#56A8F5')}
        <Path d="M42 75.5 Q50 83 58 75.5" fill="none" stroke={INK} strokeWidth={2} />
        <Path d="M20 101 L66 77 L74 80 L30 101 Z" fill="#FFFFFF" opacity={0.9} />
      </G>
    );
    case 'top_dis': return (
      <G>
        {body('#5B6B3A')}
        <Path d="M42 75 L50 83 L58 75" fill="#4A582F" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M50 83 L50 101" stroke={INK} strokeWidth={1.6} />
        {[87, 93, 99].map(y => <Circle key={y} cx={50} cy={y} r={1.3} fill={GOLD} />)}
        <Rect x={30} y={85} width={12} height={9} fill="#4A582F" stroke={INK} strokeWidth={1.4} />
        <Rect x={58} y={85} width={12} height={9} fill="#4A582F" stroke={INK} strokeWidth={1.4} />
      </G>
    );
    case 'top_nut': return (
      <G>
        {body('#FFFFFF')}
        <Path d="M38 77 L62 77 L64 101 L36 101 Z" fill="#2FA84F" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M38 77 L44 75.5 M62 77 L56 75.5" stroke={INK} strokeWidth={1.6} />
        <Rect x={44} y={88} width={12} height={7} fill="#25883F" stroke={INK} strokeWidth={1.2} />
      </G>
    );
    case 'top_con': return (
      <G>
        {body('#262626')}
        <Path d="M35 79 C36 70 44 71 50 76 C56 71 64 70 65 79 C60 76 55 77 50 81 C45 77 40 76 35 79 Z" fill="#3A3A3A" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M50 84 C54 88 56 91 54.5 95 C53.5 97.5 46.5 97.5 45.5 95 C44 91 47 89 48 86 C49 89 50.5 89 50 84 Z" fill={ORANGE} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      </G>
    );
    default: return <G>{body('#C9CDD2')}<Path d="M42 75.5 Q50 83 58 75.5" fill="none" stroke={INK} strokeWidth={2} /></G>;
  }
}

/** Vlasy: část za hlavou (dlouhé, culík, afro, drdol) */
function HairBack({ k, c }: { k: string; c: string }) {
  const st = { fill: c, stroke: INK, strokeWidth: SW, strokeLinejoin: 'round' as const };
  switch (k) {
    case 'hair_long': return <Path d="M30 46 C28 27 38 19 50 19 C62 19 72 27 70 46 L72 80 L60 80 L61 52 L39 52 L40 80 L28 80 Z" {...st} />;
    case 'hair_ponytail': return (
      <G>
        <Path d="M63 32 C77 34 80 52 72 66 C71 55 68 46 61 41 Z" {...st} />
        <Circle cx={63.5} cy={35} r={2.8} fill={ORANGE} stroke={INK} strokeWidth={1.4} />
      </G>
    );
    case 'hair_bun': return <Circle cx={50} cy={21} r={8.5} {...st} />;
    case 'hair_afro': return <Circle cx={50} cy={40} r={27} {...st} />;
    default: return null;
  }
}

/** Vlasy: část přes hlavu */
function HairFront({ k, c }: { k: string; c: string }) {
  const st = { fill: c, stroke: INK, strokeWidth: SW, strokeLinejoin: 'round' as const };
  switch (k) {
    case 'hair_buzz': return <Path d="M33 44 C33 30 40 25.5 50 25.5 C60 25.5 67 30 67 44 C64 37 58 34 50 34 C42 34 36 37 33 44 Z" {...st} />;
    case 'hair_short': return <Path d="M32 46 C30 30 39 22 51 22 C62 22 70 29 68 46 C66 39 63 35 60 33 C55 37 45 38 38 36 C35 39 33 42 32 46 Z" {...st} />;
    case 'hair_long': return <Path d="M32 47 C30 30 39 22 50 22 C61 22 70 30 68 47 C64 37 57 32.5 50 32.5 C43 32.5 36 37 32 47 Z" {...st} />;
    case 'hair_ponytail':
    case 'hair_bun': return <Path d="M33 44 C33 29 40 24.5 50 24.5 C60 24.5 67 29 67 44 C63 36 57 33 50 33 C43 33 37 36 33 44 Z" {...st} />;
    case 'hair_afro': return (
      <G>
        <Path d="M32.5 43 C32 29 40 25.5 50 25.5 C60 25.5 68 29 67.5 43 C62 36.5 56 35.5 50 35.5 C44 35.5 38 36.5 32.5 43 Z" fill={c} />
        <Path d="M32.5 43 C38 36.5 44 35.5 50 35.5 C56 35.5 62 36.5 67.5 43" fill="none" stroke={INK} strokeWidth={SW} strokeLinecap="round" />
      </G>
    );
    case 'hair_mohawk': return <Path d="M45 33 L43 13 L47.5 19 L50 9 L52.5 19 L57 13 L55 33 C52 31 48 31 45 33 Z" {...st} />;
    default: return null;
  }
}

function Beard({ k, c }: { k: string; c: string }) {
  switch (k) {
    case 'beard_stubble': return <Path d="M34.5 51 C35.5 64 43.5 68 50 68 C56.5 68 64.5 64 65.5 51 C62 60 57 63 50 63 C43 63 38 60 34.5 51 Z" fill={c} opacity={0.4} />;
    case 'beard_mustache': return <Path d="M42.5 54.5 C45.5 51 49 52 50 53.5 C51 52 54.5 51 57.5 54.5 C54.5 56 51 55.5 50 55 C49 55.5 45.5 56 42.5 54.5 Z" fill={c} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />;
    case 'beard_full': return <Path d="M33.5 48 C33 66 42 72.5 50 72.5 C58 72.5 67 66 66.5 48 C64 55.5 60.5 57.5 56 57.5 L44 57.5 C39.5 57.5 36 55.5 33.5 48 Z" fill={c} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />;
    default: return null;
  }
}

/** Doplňky na hlavě a v obličeji (přes vlasy) */
function AccHead({ k }: { k: string }) {
  switch (k) {
    case 'acc_headband': return <Path d="M33 37 C40 32.5 60 32.5 67 37 L67.5 41.5 C60 37 40 37 32.5 41.5 Z" fill={ORANGE} stroke={INK} strokeWidth={2} strokeLinejoin="round" />;
    case 'acc_glasses': return (
      <G fill="#FFFFFF" fillOpacity={0.25} stroke={INK} strokeWidth={1.9}>
        <Circle cx={43.5} cy={47} r={5.2} /><Circle cx={56.5} cy={47} r={5.2} />
        <Path d="M48.7 46.5 L51.3 46.5 M38.3 46 L33.5 44.5 M61.7 46 L66.5 44.5" fill="none" />
      </G>
    );
    case 'acc_sunglasses': return (
      <G stroke={INK} strokeWidth={1.8} strokeLinejoin="round">
        <Path d="M37 43.5 L49 43.5 L48.5 48 Q43 52.5 37.5 48 Z" fill={INK} />
        <Path d="M51 43.5 L63 43.5 L62.5 48 Q57 52.5 51.5 48 Z" fill={INK} />
        <Path d="M49 44.5 L51 44.5 M37 44 L33.5 43 M63 44 L66.5 43" fill="none" />
        <Path d="M39 45 L42 45" stroke="#FFFFFF" strokeWidth={1.2} />
      </G>
    );
    case 'acc_cap': return (
      <G stroke={INK} strokeWidth={SW} strokeLinejoin="round">
        <Path d="M32 39 C32 25 40 20 50 20 C60 20 68 25 68 39 Z" fill={ORANGE} />
        <Path d="M30 39.5 Q50 33 70 39.5 Q50 46 30 39.5 Z" fill="#D94815" />
        <Circle cx={50} cy={20.5} r={1.8} fill={INK} />
      </G>
    );
    case 'acc_headphones': return (
      <G stroke={INK} strokeWidth={SW} strokeLinejoin="round">
        <Path d="M30.5 46 C30.5 18 69.5 18 69.5 46" fill="none" strokeWidth={4} />
        <Rect x={26} y={41} width={8} height={14} rx={2} fill={ORANGE} />
        <Rect x={66} y={41} width={8} height={14} rx={2} fill={ORANGE} />
      </G>
    );
    case 'acc_crown': return (
      <G stroke={INK} strokeWidth={2} strokeLinejoin="round">
        <Path d="M35 29 L37 13 L43.5 21 L50 9 L56.5 21 L63 13 L65 29 Z" fill={GOLD} />
        <Circle cx={50} cy={23} r={2} fill={ORANGE} /><Circle cx={41} cy={25} r={1.5} fill="#3A7BD5" /><Circle cx={59} cy={25} r={1.5} fill="#3A7BD5" />
      </G>
    );
    case 'acc_nut': return (
      <G stroke={INK} strokeWidth={2} strokeLinejoin="round">
        <Path d="M36 33 C28 30 30 16 39 18 C40 9 60 9 61 18 C70 16 72 30 64 33 Z" fill="#FFFFFF" />
        <Rect x={36} y={30} width={28} height={7} fill="#FFFFFF" />
      </G>
    );
    default: return null;
  }
}

/** Doplňky na hrudi */
function AccChest({ k }: { k: string }) {
  switch (k) {
    case 'acc_medal': return (
      <G>
        <Path d="M43 75.5 L50 88 L57 75.5" fill="none" stroke="#2E5AAC" strokeWidth={3.2} strokeLinejoin="round" />
        <Circle cx={50} cy={91.5} r={6} fill={GOLD} stroke={INK} strokeWidth={1.8} />
        <SvgText x={50} y={94.5} fontSize={7.5} fontWeight="bold" fill={INK} textAnchor="middle">1</SvgText>
      </G>
    );
    case 'acc_chain': return (
      <G>
        <Path d="M39 76.5 Q50 93 61 76.5" fill="none" stroke={GOLD} strokeWidth={3} />
        <Path d="M39 76.5 Q50 93 61 76.5" fill="none" stroke={INK} strokeWidth={0.8} strokeDasharray="2 2" />
        <Rect x={46.5} y={86} width={7} height={8} rx={1} fill={GOLD} stroke={INK} strokeWidth={1.4} />
      </G>
    );
    case 'acc_str': return (
      <G>
        <Path d="M39 76.5 Q50 91 61 76.5" fill="none" stroke="#9A9A9A" strokeWidth={2.4} />
        <Rect x={44} y={88.5} width={12} height={2.4} fill="#9A9A9A" stroke={INK} strokeWidth={1} />
        <Rect x={42} y={85.5} width={3.5} height={8.5} rx={1} fill={INK} />
        <Rect x={54.5} y={85.5} width={3.5} height={8.5} rx={1} fill={INK} />
      </G>
    );
    case 'acc_end': return (
      <G>
        <Rect x={39} y={84} width={22} height={14} fill="#FFFFFF" stroke={INK} strokeWidth={1.6} />
        <SvgText x={50} y={95} fontSize={10} fontWeight="bold" fill={INK} textAnchor="middle">42</SvgText>
        <Circle cx={41.5} cy={86.5} r={0.9} fill={INK} /><Circle cx={58.5} cy={86.5} r={0.9} fill={INK} />
      </G>
    );
    case 'acc_dis': return (
      <G>
        <Path d="M42 75.5 L50 88 L58 75.5" fill="none" stroke="#6C5CE7" strokeWidth={1.8} />
        <Path d="M46 88 L56 88 L56 94 L50 94 Q46 94 46 91 Z" fill="#C0C0C0" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
        <Circle cx={49} cy={91} r={1.2} fill={INK} />
      </G>
    );
    case 'acc_con': return (
      <G>
        <Circle cx={60} cy={88} r={7} fill={GOLD} stroke={INK} strokeWidth={1.6} />
        <Path d="M60 82.5 C63 85.5 64.5 88 63.3 91 C62.5 93 57.5 93 56.7 91 C55.5 88 57.8 86.5 58.6 84.5 C59.3 86.6 60.3 86.6 60 82.5 Z" fill={ORANGE} stroke={INK} strokeWidth={1} />
      </G>
    );
    default: return null;
  }
}

/** Postava jako SVG (bez rámečku) */
export function AvatarSvg({ look, size }: { look: Look; size: number }) {
  const l = { ...DEFAULT_LOOK, ...look };
  const skin = skinColor(l.skin!);
  const hc = hairColor(l.hair_color!);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Background k={l.bg!} />
      <Top k={l.top!} skin={skin} />
      <HairBack k={l.hair!} c={hc} />
      <Path d="M44 60 L44 76 L56 76 L56 60 Z" fill={skin} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <AccChest k={l.acc!} />
      <Ellipse cx={33} cy={48} rx={3.6} ry={5.6} fill={skin} stroke={INK} strokeWidth={SW} />
      <Ellipse cx={67} cy={48} rx={3.6} ry={5.6} fill={skin} stroke={INK} strokeWidth={SW} />
      <Ellipse cx={50} cy={46} rx={17} ry={20} fill={skin} stroke={INK} strokeWidth={SW} />
      <Beard k={l.beard!} c={hc} />
      <Path d="M40 41.5 Q43.5 39.3 47 41.5 M53 41.5 Q56.5 39.3 60 41.5" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      <Circle cx={43.5} cy={47} r={2.2} fill={INK} />
      <Circle cx={56.5} cy={47} r={2.2} fill={INK} />
      <Path d="M50 49 L48.6 53 L51.2 53" fill="none" stroke={INK} strokeWidth={1.3} strokeLinejoin="round" opacity={0.6} />
      <Path d="M45 57 Q50 61 55 57" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <HairFront k={l.hair!} c={hc} />
      <AccHead k={l.acc!} />
    </Svg>
  );
}
