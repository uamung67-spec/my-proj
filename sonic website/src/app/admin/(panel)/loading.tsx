export default function AdminLoading() {
  return (
    <div role="status" className="grid min-h-[50vh] place-items-center">
      <span className="size-10 animate-spin rounded-full border-2 border-[#1c2444] border-t-[#17e0d6]" />
      <span className="sr-only">در حال بارگذاری…</span>
    </div>
  );
}
