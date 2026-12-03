// Addresses of the public signage / TV screens: /signage, /tv/<slug>, /<facility number>
// and /<number>-<name> (also under /s/). These never depend on who is signed in on the
// browser (App.jsx renders them before any sign-in screen; AuthContext never sends them
// to /login on an idle timeout). Keep in step with the routes in App.jsx and the
// pattern in pages/signage/SignageScreen.jsx.
export const isPublicScreenPath = (pathname = '') =>
  pathname === '/signage' || pathname.startsWith('/tv/')
  || /^\/(s\/)?\d{3,7}(-[a-z0-9-]+)?\/?$/i.test(pathname)
