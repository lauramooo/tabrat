import { CheckCircleIcon, LinkIcon, PencilIcon, ReopenIcon, SaveIcon, SendIcon, TrashIcon } from '@/components/FigmaIcons';
import type { FanItem } from '@/components/design';
import { C } from '@/constants/colors';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';

/** What a trip or home's ⋮ offers — the same on its Expenses and Balance tabs. */
export type GroupActions = {
  closeLabel: string;
  closed?: boolean;
  onEdit: () => void;
  onShare: () => void;
  onCloseGroup: () => void;
  /** A closed group offers Reopen in place of Close only when this is given (homes); trips always show Close. */
  onReopen?: () => void;
  onDelete: () => void;
  /** The view-only web link for friends without the app (GroupPageTop fills these two in). */
  onViewLink?: () => void;
  /** The whole ledger as a spreadsheet. */
  onExport?: () => void;
};

/** The ⋮'s pills (fanned out by the cover's `MoreActions`), pressed in `tint` — the group's light colour. */
export function groupActionItems(a: GroupActions, tint: string): FanItem[] {
  return [
    { key: 'edit', label: 'Edit', Icon: PencilIcon, pressBorderColor: tint, onPress: () => { lightHaptic(); a.onEdit(); } },
    { key: 'share', label: 'Share', Icon: SendIcon, pressBorderColor: tint, onPress: () => { lightHaptic(); a.onShare(); } },
    a.closed && a.onReopen
      ? { key: 'reopen', label: 'Reopen', Icon: ReopenIcon, pressBorderColor: tint, onPress: () => { mediumHaptic(); a.onReopen!(); } }
      : { key: 'close', label: a.closeLabel, Icon: CheckCircleIcon, pressBorderColor: tint, onPress: () => { mediumHaptic(); a.onCloseGroup(); } },
    ...(a.onViewLink ? [{ key: 'link', label: 'View-only link', Icon: LinkIcon, pressBorderColor: tint, onPress: () => { lightHaptic(); a.onViewLink!(); } }] : []),
    ...(a.onExport ? [{ key: 'export', label: 'Export CSV', Icon: SaveIcon, pressBorderColor: tint, onPress: () => { lightHaptic(); a.onExport!(); } }] : []),
    { key: 'delete', label: 'Delete', Icon: TrashIcon, color: C.errorText, pressBorderColor: C.errorSoft, onPress: a.onDelete },
  ];
}
