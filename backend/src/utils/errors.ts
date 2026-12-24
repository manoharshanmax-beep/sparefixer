// Throw one of these to answer with a message the visitor can read.
export class Problem extends Error { constructor(message: string, public status = 400, public code = '', public details?: unknown) { super(message); } }
export const notFound = (what = 'That') => new Problem(`${what} was not found`, 404, 'not_found');
export const forbidden = (message = 'Your account cannot do this') => new Problem(message, 403, 'forbidden');
