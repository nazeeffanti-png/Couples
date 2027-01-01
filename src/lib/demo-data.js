export const initialDemoData = {
  messages: [
    {
      id: "demo-1",
      sender_id: "vick",
      kind: "love_note",
      body: "Just a little reminder: you make ordinary days feel like my favourite ones. 🤍",
      created_at: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    },
    {
      id: "demo-2",
      sender_id: "fanti",
      kind: "message",
      body: "Already counting down to our next date night.",
      created_at: new Date(Date.now() - 1000 * 60 * 34).toISOString(),
    },
  ],
  activities: [
    {
      id: "activity-1",
      title: "Ask each other 3 questions you have never asked before",
      category: "Talk",
      status: "planned",
      scheduled_at: null,
    },
    {
      id: "activity-2",
      title: "Make a playlist for your next road trip",
      category: "Create",
      status: "planned",
      scheduled_at: null,
    },
    {
      id: "activity-3",
      title: "Take a walk and find a place neither of you has been",
      category: "Date",
      status: "completed",
      scheduled_at: null,
    },
  ],
  memories: [
    {
      id: "memory-1",
      title: "Our first proper date",
      caption: "The night turned into hours of talking. Still one of my favourites.",
      memory_date: "2026-09-14",
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
    },
  ],
  calls: [],
  celebrations: [
    {
      id: "celebration-1",
      title: "Your big heart",
      message: "I love how you always make people feel seen. Never stop being you.",
      sender_id: "fanti",
      recipient_id: "vick",
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    },
  ],
};

export function readDemoData() {
  try {
    const saved = localStorage.getItem("fanti-vick-demo");
    return saved ? { ...initialDemoData, ...JSON.parse(saved) } : initialDemoData;
  } catch {
    return initialDemoData;
  }
}

export function saveDemoData(data) {
  localStorage.setItem("fanti-vick-demo", JSON.stringify(data));
}
