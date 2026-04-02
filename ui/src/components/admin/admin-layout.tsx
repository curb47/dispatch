import type { ReactNode } from 'react';
import AdminSidebar from './admin-sidebar';

type AdminLayoutProps = {
  currentPath: string;
  navigate: (to: string) => void;
  children: ReactNode;
};

export default function AdminLayout({ currentPath, navigate, children }: AdminLayoutProps) {
  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-0">
      <AdminSidebar currentPath={currentPath} navigate={navigate} />
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8">
        {children}
      </main>
    </div>
  );
}
