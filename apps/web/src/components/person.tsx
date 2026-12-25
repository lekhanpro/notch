import type { PersonDto } from '@notch/shared/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getInitials } from '@/lib/utils';

export function PersonAvatar({ person, className }: { person: PersonDto; className?: string }) {
  return (
    <Avatar className={className} title={person.name}>
      <AvatarImage src={person.avatarUrl ?? undefined} alt="" />
      <AvatarFallback className="text-[10px]" aria-label={person.name}>
        {getInitials(person.name)}
      </AvatarFallback>
    </Avatar>
  );
}
