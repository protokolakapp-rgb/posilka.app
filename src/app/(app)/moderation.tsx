import { ModerationQueue } from '@/components/Moderation';
import { Screen } from '@/components/ui';

/** Fronta nahlášení (stejná jako v záložce Admin) */
export default function Moderation() {
  return <Screen edges={['bottom']}><ModerationQueue /></Screen>;
}
