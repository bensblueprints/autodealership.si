// Copy this entry into the Southern-only package's functions directory.
// Netlify requires literal exported route config in the discovered entry file.
import handler from '../southern-inventory-function.mjs';
export default handler;
export const config={path:'/api/showroom-inventory'};
