import { useCallback, useState } from 'react';

// The vehicle someone is buying for right now. It lasts for one round of shopping in this tab, also over a reload or a sign-in, and the
// homepage starts over. No list of vehicles is kept: a part in the cart or in an order carries its own.
const KEY = 'sparefixer:vehicle';
export function useVehicle() {
  const [vehicle, set] = useState(() => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } });
  const pickVehicle = useCallback((v) => { set(v); try { if (v) sessionStorage.setItem(KEY, JSON.stringify(v)); else sessionStorage.removeItem(KEY); } catch { /* storage is blocked, so it lasts until a reload */ } }, []);
  return { vehicle, pickVehicle, clearVehicle: useCallback(() => pickVehicle(null), [pickVehicle]) };
}
