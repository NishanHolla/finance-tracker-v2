export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function badRequest(message: string) {
  return new ApiError(400, message);
}

export function notFound(message: string) {
  return new ApiError(404, message);
}

export function internalError(message = "Internal server error") {
  return new ApiError(500, message);
}

