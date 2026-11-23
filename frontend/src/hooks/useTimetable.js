import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  copyTimetableDay,
  createTimetableSubject,
  deleteTimetableSubject,
  fetchTimetable,
  saveTimetableSettings,
  updateTimetableSubject,
} from '@/lib/api';
import { normalizeTimetableSettings } from '@/lib/timetable';

export const timetableQueryKey = ['timetable'];

export const emptyTimetable = {
  settings: normalizeTimetableSettings({}),
  version: 0,
  updatedAt: null,
  subjects: [],
};

export const useTimetable = (userId) => {
  const queryClient = useQueryClient();
  const queryKey = timetableQueryKey;

  const query = useQuery({
    queryKey,
    queryFn: async () => (await fetchTimetable()).data,
    enabled: Boolean(userId),
    staleTime: 5 * 60 * 1000,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey });

  const settingsMutation = useMutation({
    mutationFn: async ({ settings, version }) =>
      (await saveTimetableSettings({ ...settings, version })).data,
    onSuccess: (payload) => {
      queryClient.setQueryData(queryKey, (current) => ({
        ...(current ?? emptyTimetable),
        settings: payload.settings,
        version: payload.version,
        updatedAt: payload.updatedAt,
      }));
    },
  });

  const createMutation = useMutation({
    mutationFn: async (payload) => (await createTimetableSubject(payload)).data.subject,
    onSuccess: invalidate,
  });

  const updateMutation = useMutation({
    mutationFn: async ({ subjectId, payload }) =>
      (await updateTimetableSubject(subjectId, payload)).data.subject,
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: async (subjectId) => (await deleteTimetableSubject(subjectId)).data,
    onSuccess: invalidate,
  });

  const copyDayMutation = useMutation({
    mutationFn: async ({ fromDay, toDay }) => (await copyTimetableDay(fromDay, toDay)).data,
    onSuccess: invalidate,
  });

  return {
    timetable: query.data ?? emptyTimetable,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    saveSettings: settingsMutation.mutateAsync,
    isSavingSettings: settingsMutation.isPending,
    createSubject: createMutation.mutateAsync,
    isCreatingSubject: createMutation.isPending,
    updateSubject: updateMutation.mutateAsync,
    isUpdatingSubject: updateMutation.isPending,
    deleteSubject: deleteMutation.mutateAsync,
    isDeletingSubject: deleteMutation.isPending,
    copyDay: copyDayMutation.mutateAsync,
    isCopyingDay: copyDayMutation.isPending,
  };
};

export default useTimetable;
