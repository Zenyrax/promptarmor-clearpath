// Shared by the browser and the server. No server-only imports here.

export type Template = {
  id: string;
  name: string;
  body: string;
};

export const MAX_TEMPLATE_NAME_LENGTH = 120;
// The same ceiling as a request's copy, since a template becomes the copy.
export const MAX_TEMPLATE_BODY_LENGTH = 50_000;
