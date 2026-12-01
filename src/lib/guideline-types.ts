// Shared by the browser and the server. No server-only imports here.

export type Guideline = {
  id: string;
  text: string;
};

export const MAX_GUIDELINE_LENGTH = 1000;
