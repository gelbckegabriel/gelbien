import type { LayoutProblem } from "../sheet-layout";

/** The server answered, and it was a no: `status`, and a `code` that says why (googleErrorCode) */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    /** what to put back in the spreadsheet, when it was changed by hand */
    public problem?: LayoutProblem,
    /** how many of the changes sent are in the sheet all the same: it's the next one that was refused */
    public done = 0,
  ) {
    super(message);
  }
}
