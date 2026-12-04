import { useEffect, useState, useCallback } from "react";
import { getEmployeeList, employeeListUrl } from "../api/employee/index";
import { peekApiCache } from "../api/services/apiCache";

export const useEmployees = (isActive = 1) => {
  // Coming back to the page: draw the cached list at once (no spinner); the
  // fetch below refreshes it quietly if it's older than the cache time.
  const [employees, setEmployees] = useState(
    () => peekApiCache(employeeListUrl(isActive))?.data ?? [],
  );
  const [loading, setLoading] = useState(
    () => !peekApiCache(employeeListUrl(isActive)),
  );

  const fetchEmployees = useCallback(async () => {
    try {
      // Spinner only when there's nothing to show yet.
      const cached = peekApiCache(employeeListUrl(isActive));
      if (cached) setEmployees(cached.data);
      setLoading(!cached);
      const data = await getEmployeeList(isActive);
      setEmployees(data);
    } catch (error) {
      console.error("Failed to fetch employees:", error);
    } finally {
      setLoading(false);
    }
  }, [isActive]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  return {
    employees,
    loading,
    refetch: fetchEmployees, // 🔥 THIS IS THE KEY
  };
};
