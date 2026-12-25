export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background flex min-h-screen flex-col items-center justify-center px-4">
      <div className="mb-8 flex flex-col items-center space-y-2">
        <div className="flex items-center gap-2">
          <div className="bg-primary flex h-10 w-10 items-center justify-center rounded-lg">
            <span className="text-primary-foreground text-lg font-bold">N</span>
          </div>
          <span className="text-foreground text-2xl font-bold">Notch</span>
        </div>
        <p className="text-muted-foreground text-sm">Task management for modern teams</p>
      </div>
      <div className="w-full max-w-md">
        <div className="bg-card rounded-xl border p-8 shadow-lg">{children}</div>
      </div>
    </div>
  );
}
