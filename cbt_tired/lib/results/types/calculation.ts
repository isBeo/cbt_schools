/**
 * A calculation result that callers must narrow by status before reading
 * its payload. This keeps incomplete data distinct from invalid data.
 */
export type CalculationResult<TData> =
  | {
      status: "SUCCESS"
      data: TData
    }
  | {
      status: "INCOMPLETE"
      message: string
      missing: readonly string[]
    }
  | {
      status: "INVALID"
      message: string
      errors: readonly string[]
    }
