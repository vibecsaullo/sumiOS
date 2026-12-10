export default function Loading() {
  return (
    <div className="p-4 sm:p-6 space-y-4 animate-pulse">
      <div className="h-8 w-48 rounded-2xl bg-black/[0.06]" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="h-28 rounded-3xl bg-black/[0.04]" />
        <div className="h-28 rounded-3xl bg-black/[0.04]" />
        <div className="h-28 rounded-3xl bg-black/[0.04]" />
      </div>
      <div className="h-64 rounded-3xl bg-black/[0.04]" />
    </div>
  );
}
