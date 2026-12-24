import { Botanical } from '@/pages/auth/Botanical';

export function UserHeading({
  title,
  eyebrow,
  description,
}: {
  title: string;
  eyebrow: string;
  description?: string;
}) {
  return (
    <div className="users-heading mb-6">
      <span className="story-tag">
        <span />
        {eyebrow}
      </span>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      <Botanical />
    </div>
  );
}
