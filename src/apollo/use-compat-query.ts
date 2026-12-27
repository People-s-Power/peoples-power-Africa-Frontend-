import {
  DocumentNode,
  OperationVariables,
  QueryHookOptions,
  QueryResult,
  TypedDocumentNode,
  useQuery as useApolloQuery,
} from "@apollo/client"
import { useEffect, useRef } from "react"

type CompatQueryOptions<TData, TVariables extends OperationVariables> = Omit<
  QueryHookOptions<TData, TVariables>,
  "onCompleted" | "onError"
> & {
  onCompleted?: (data: TData) => void
  onError?: (error: QueryResult<TData, TVariables>["error"]) => void
}

/**
 * Apollo 3.14 deprecated query lifecycle callbacks and Apollo 4 removes them.
 * Keep legacy call sites behaviorally stable while executing side effects from
 * React effects, which is the supported lifecycle model going forward.
 */
export function useCompatQuery<TData = any, TVariables extends OperationVariables = OperationVariables>(
  query: DocumentNode | TypedDocumentNode<TData, TVariables>,
  options: CompatQueryOptions<TData, TVariables> = {},
): QueryResult<TData, TVariables> {
  const { onCompleted, onError, ...apolloOptions } = options
  const result = useApolloQuery<TData, TVariables>(query, apolloOptions)
  const completedRef = useRef(onCompleted)
  const errorRef = useRef(onError)
  const lastDataRef = useRef<TData | undefined>()
  const lastErrorRef = useRef<unknown>()

  completedRef.current = onCompleted
  errorRef.current = onError

  useEffect(() => {
    if (result.data === undefined || result.data === lastDataRef.current) return
    lastDataRef.current = result.data
    completedRef.current?.(result.data)
  }, [result.data])

  useEffect(() => {
    if (!result.error || result.error === lastErrorRef.current) return
    lastErrorRef.current = result.error
    errorRef.current?.(result.error)
  }, [result.error])

  return result
}
