import type { ReactNode } from 'react';
import AdminSidebar from './admin-sidebar';

type AdminLayoutProps = {
  currentPath: string;
  navigate: (to: string) => void;
  children: ReactNode;
};

export default function AdminLayout({ currentPath, navigate, children }: AdminLayoutProps) {
  return (
    <div className="flex flex-1 min-h-0">
      <AdminSidebar currentPath={currentPath} navigate={navigate} />
      <main className="flex-1 overflow-y-auto p-6 sm:p-8">
        {children}
      </main>
    </div>
  );
}
