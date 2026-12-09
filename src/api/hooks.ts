import { useQuery } from '@tanstack/react-query';
import {
  getContests,
  getProblemset,
  getUserInfo,
  getUserRating,
  syncSubmissions,
} from './client';

export function useProblemset() {
  return useQuery({
    queryKey: ['cf', 'problemset'],
    queryFn: () => getProblemset(false),
    staleTime: 60 * 60 * 1000, // 1h in memory; Dexie handles 24h
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
}

export function useContests() {
  return useQuery({
    queryKey: ['cf', 'contests'],
    queryFn: () => getContests(false),
    staleTime: 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
}

export function useUserInfo(handle: string | null) {
  return useQuery({
    queryKey: ['cf', 'userInfo', handle?.toLowerCase()],
    queryFn: () => getUserInfo(handle!, false),
    enabled: Boolean(handle),
    staleTime: 15 * 60 * 1000,
    retry: 1,
  });
}

export function useUserRating(handle: string | null) {
  return useQuery({
    queryKey: ['cf', 'userRating', handle?.toLowerCase()],
    queryFn: () => getUserRating(handle!, false),
    enabled: Boolean(handle),
    staleTime: 20 * 60 * 1000,
    retry: 1,
  });
}

export function useSubmissions(handle: string | null) {
  return useQuery({
    queryKey: ['cf', 'submissions', handle?.toLowerCase()],
    queryFn: () => syncSubmissions(handle!),
    enabled: Boolean(handle),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: true,
    refetchInterval: 3 * 60 * 1000, // auto-verify completion every 3 min while open
    retry: 1,
  });
}
