/**
 * Tah prstem mezi záložkami (tabs/_layout.tsx) nesmí krást vodorovné posouvání řad čipů,
 * záložek a barev jídla. Vodorovný seznam si při dotyku „zabere“ gesto: rozšiř na jeho
 * ScrollView `{...noTabSwipe}` a záložky se při tom tahu nepřepnou.
 * Pojistka: kdyby konec dotyku nedorazil, zábor sám vyprší po 4 s.
 */
let heldAt = 0;
export const tabSwipeBlocked = () => heldAt > 0 && Date.now() - heldAt < 4000;
export const noTabSwipe = {
  onTouchStart: () => { heldAt = Date.now(); },
  onTouchEnd: () => { heldAt = 0; },
  onTouchCancel: () => { heldAt = 0; },
};
