export const PREVIOUS_SURVEY_ACTIONS = [
  { id: "check-ins", action: "Managers now hold a short monthly check-in with each team member.", june: 3.2 },
  { id: "request-board", action: "A shared request board was set up so questions reach the right person.", june: 3.0 },
  { id: "first-week", action: "New team members now get a first-week plan.", june: 3.4 },
];

export const DEFAULT_SURVEY_QUESTIONS = [
  "I know what is expected of me at work.",
  "I have the tools and information I need to do my job well.",
  "My manager gives me useful feedback.",
  "I feel comfortable sharing ideas or concerns.",
  "Good work is recognized here.",
  "I can see how my work contributes to company goals.",
  "People here treat each other with respect.",
  "I would recommend Northvale Works as a good place to work.",
  "The monthly check-ins help me know where I stand.",
  "It is easier to get an answer to a work question than it was last spring.",
  "New team members get the information they need in their first week.",
].map((text, i) => ({
  id: "survey-" + (i + 1),
  text,
  trendId: "survey-" + (i + 1),
  followUp: i >= 8 ? PREVIOUS_SURVEY_ACTIONS[i - 8].id : null,
}));
