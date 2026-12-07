import useModuleAccess from "./useModuleAccess";

// Superadmin, or the "Reveal bank and ID numbers" tick (Org Chart or the
// role's defaults) -- same rule as the backend (app/services/confidential.py).
export default function useCanReveal() {
  const { isSuperAdmin, grantedModules } = useModuleAccess();
  return isSuperAdmin || grantedModules.has("hris.reveal_ids");
}
