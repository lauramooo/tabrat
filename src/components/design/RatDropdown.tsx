import { Avatar } from '@/components/Avatar';
import { useNickname } from '@/utils/nicknames';
import { ChipDropdown } from './ChipDropdown';

/**
 * The "All rats" filter on a trip or home's Dashboard, Expenses and Rats tabs: the button shows the
 * picked person's bubble and name, and the list shows everyone's. `value` is '' for all rats.
 * `people` is in the group's order (the device user first), which sets the bubble colors.
 */
export function RatDropdown({ people, myName, value, onChange }: {
  people: string[]; myName: string; value: string; onChange: (value: string) => void;
}) {
  const nick = useNickname();
  const options = ['', ...(people.includes(myName) ? [myName, ...people.filter((n) => n !== myName)] : people)].map((name) => ({
    value: name,
    label: name ? nick(name) : 'All rats',
    icon: name ? (size: number) => <Avatar name={name} index={Math.max(people.indexOf(name), 0)} size={size} /> : undefined,
  }));
  return <ChipDropdown options={options} value={value} onChange={onChange} />;
}
