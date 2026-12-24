import Link from "next/link";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  center,
  as: Tag = "h2",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: { label: string; href: string };
  center?: boolean;
  as?: "h1" | "h2";
}) {
  return (
    <div className={cn("mb-12 flex flex-col gap-6", center ? "items-center text-center" : "md:flex-row md:items-end md:justify-between")}>
      <div className={cn("max-w-2xl", center && "flex flex-col items-center")}>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <Tag className={cn("mt-4 font-black leading-[1.45]", Tag === "h1" ? "text-4xl sm:text-5xl" : "text-3xl sm:text-[2.6rem]")}>{title}</Tag>
        {description && <p className="mt-3 leading-8 text-muted">{description}</p>}
      </div>
      {action?.label && action.href && (
        <Link href={action.href} className="btn btn-ghost btn-sm shrink-0 self-start md:self-auto">
          {action.label}
          <Icon name="arrow" size={16} />
        </Link>
      )}
    </div>
  );
}
