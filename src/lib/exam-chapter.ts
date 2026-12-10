export type Chapter = {
  chapter_id: "21";
  title: string;
  sections: { section_id: string; heading: string; body: string; sources?: { label: string; url: string }[]; past_questions: { question_id: string; source: string; kind?: "cross"; feedback?: string }[] }[];
  mock: { stem: string; options: string[]; correct: number; explanation: string }[];
};

export const example: Chapter = {
  chapter_id: "21", title: "類流感",
  sections: [{ section_id: "intro", heading: "段落試閱", body: "原創流程示例。編輯核實來源後，可在此段加入題庫連結。", past_questions: [] }],
  mock: [{ stem: "本章示例中，哪一項能追溯段落引用的題目？", options: ["題庫 ID 與來源", "畫面捲動位置"], correct: 0, explanation: "題庫 ID 指向既有題目，來源供編輯核對。" }],
};
