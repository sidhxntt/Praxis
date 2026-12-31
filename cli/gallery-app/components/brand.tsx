/** The mark and name at the top of the menu; its line meets the page header's. */
export function Brand({ name }: { name: string }) {
  return (
    <div className="flex h-(--header-height) items-center gap-2.5 border-b px-4 text-base font-semibold">
      <span className="size-3.5 rounded-full bg-primary" aria-hidden="true" />
      {name}
    </div>
  );
}
