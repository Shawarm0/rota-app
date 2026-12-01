import { useQuery } from "@tanstack/react-query";
import * as dashboardApi from "../api/dashboard.api";

export function useDashboard(enabled = true) {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: dashboardApi.getDashboard,
    enabled,
  });
}

export function useShiftsToCover(enabled = true) {
  return useQuery({
    queryKey: ["shiftsToCover"],
    queryFn: dashboardApi.getShiftsToCover,
    enabled,
  });
}

export function useStaffing(weekStart: string) {
  return useQuery({
    queryKey: ["staffing", weekStart],
    queryFn: () => dashboardApi.getStaffing(weekStart),
    enabled: !!weekStart,
  });
}

export function useEmployeeSummaries(weekStart: string, storeId?: string) {
  return useQuery({
    queryKey: ["employeeSummaries", weekStart, storeId ?? ""],
    queryFn: () => dashboardApi.getEmployeeSummaries(weekStart, storeId),
  });
}
