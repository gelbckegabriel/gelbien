/** The server answered, and it was a no: `status`, and a `code` that says why (googleErrorCode) */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
