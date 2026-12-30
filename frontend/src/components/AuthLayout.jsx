// Content-only wrapper for public/auth pages. The sidebar and page shell live in
// the single persistent LayoutShell in App.jsx so navigation never remounts or
// animates the sidebar along with the page card.
const AuthLayout = ({ children }) => (
  <div className='flex min-h-screen w-full items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(168,85,247,0.22),transparent_40%),linear-gradient(135deg,#f5f7fb,#eef2ff)] px-4 pb-6 pt-20 dark:bg-[radial-gradient(circle_at_top,_rgba(168,85,247,0.2),transparent_38%),linear-gradient(135deg,#0f172a,#111827)] sm:p-6'>
    <div className='flex w-full justify-center'>
      {children}
    </div>
  </div>
);

export default AuthLayout;
