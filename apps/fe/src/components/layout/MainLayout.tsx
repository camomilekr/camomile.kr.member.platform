import { Outlet } from 'react-router';
import { CamoToaster } from '@/components/camo/sonner';

export function MainLayout() {
  return (
    <div className="min-h-screen bg-[#fdfdfb] text-[#273d36]">
      <Outlet />
      <CamoToaster theme="light" />
    </div>
  );
}
