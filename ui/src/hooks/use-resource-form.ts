import { useReducer, useEffect, useCallback } from 'react';

type FormState<T> = {
  data: Partial<T>;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  isNew: boolean;
};

type FormAction<T> =
  | { type: 'set_data'; data: Partial<T> }
  | { type: 'set_field'; field: string; value: unknown }
  | { type: 'set_loading'; loading: boolean }
  | { type: 'set_submitting'; submitting: boolean }
  | { type: 'set_error'; error: string | null };

function formReducer<T>(state: FormState<T>, action: FormAction<T>): FormState<T> {
  switch (action.type) {
    case 'set_data':
      return { ...state, data: action.data, loading: false };
    case 'set_field':
      return { ...state, data: { ...state.data, [action.field]: action.value } };
    case 'set_loading':
      return { ...state, loading: action.loading };
    case 'set_submitting':
      return { ...state, submitting: action.submitting };
    case 'set_error':
      return { ...state, error: action.error };
  }
}

type UseResourceFormOptions<T> = {
  getFn?: (id: string) => Promise<T>;
  createFn: (data: Partial<T>) => Promise<T>;
  updateFn: (id: string, data: Partial<T>) => Promise<T>;
  id?: string;
  defaults?: Partial<T>;
};

type UseResourceFormResult<T> = {
  data: Partial<T>;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  isNew: boolean;
  setField: (field: string, value: unknown) => void;
  setData: (data: Partial<T>) => void;
  submit: () => Promise<T | null>;
};

export function useResourceForm<T>({ getFn, createFn, updateFn, id, defaults }: UseResourceFormOptions<T>): UseResourceFormResult<T> {
  const isNew = !id;
  const [state, dispatch] = useReducer(formReducer<T>, {
    data: defaults ?? {},
    loading: !isNew,
    submitting: false,
    error: null,
    isNew,
  });

  useEffect(() => {
    if (isNew || !getFn || !id) return;
    let cancelled = false;
    dispatch({ type: 'set_loading', loading: true });
    getFn(id)
      .then((data) => { if (!cancelled) dispatch({ type: 'set_data', data: data as Partial<T> }); })
      .catch((err) => { if (!cancelled) dispatch({ type: 'set_error', error: err instanceof Error ? err.message : 'Failed to load' }); });
    return () => { cancelled = true; };
  }, [id, isNew, getFn]);

  const setField = useCallback((field: string, value: unknown) => {
    dispatch({ type: 'set_field', field, value });
  }, []);

  const setData = useCallback((data: Partial<T>) => {
    dispatch({ type: 'set_data', data });
  }, []);

  const submit = useCallback(async (): Promise<T | null> => {
    dispatch({ type: 'set_submitting', submitting: true });
    dispatch({ type: 'set_error', error: null });
    try {
      const result = isNew ? await createFn(state.data) : await updateFn(id!, state.data);
      dispatch({ type: 'set_submitting', submitting: false });
      return result;
    } catch (err) {
      dispatch({ type: 'set_error', error: err instanceof Error ? err.message : 'Save failed' });
      dispatch({ type: 'set_submitting', submitting: false });
      return null;
    }
  }, [isNew, id, state.data, createFn, updateFn]);

  return { data: state.data, loading: state.loading, submitting: state.submitting, error: state.error, isNew, setField, setData, submit };
}
