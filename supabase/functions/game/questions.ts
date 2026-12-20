export type Question = {
  id: string;
  category: string;
  prompt: string;
  choices: string[];
  answer: string;
  difficulty: number;
  type?: "multiple-choice" | "true-false" | "typed";
};

export const questions: Question[] = [
  { id: "xmas-01", category: "Christmas Trivia", prompt: "Which reindeer is famous for a glowing red nose?", choices: ["Comet", "Rudolph", "Dasher", "Cupid"], answer: "Rudolph", difficulty: 1 },
  { id: "xmas-02", category: "Christmas Trivia", prompt: "True or false: In many countries, Christmas Day is celebrated on December 25.", choices: ["True", "False"], answer: "True", difficulty: 1, type: "true-false" },
  { id: "xmas-03", category: "Christmas Trivia", prompt: "What do people traditionally place at the top of a Christmas tree?", choices: ["A star or an angel", "A stocking", "A wreath", "A bell"], answer: "A star or an angel", difficulty: 1 },
  { id: "gk-01", category: "General Knowledge", prompt: "Type the number of sides on a hexagon.", choices: [], answer: "6", difficulty: 2, type: "typed" },
  { id: "gk-02", category: "General Knowledge", prompt: "Which is the largest ocean on Earth?", choices: ["Atlantic", "Indian", "Arctic", "Pacific"], answer: "Pacific", difficulty: 2 },
  { id: "geo-01", category: "Geography", prompt: "What is the capital city of Japan?", choices: ["Kyoto", "Osaka", "Tokyo", "Hiroshima"], answer: "Tokyo", difficulty: 3 },
  { id: "geo-02", category: "Geography", prompt: "Which river flows through Paris?", choices: ["Seine", "Thames", "Danube", "Rhine"], answer: "Seine", difficulty: 3 },
  { id: "hist-01", category: "History", prompt: "In which year did the first Moon landing take place?", choices: ["1965", "1969", "1972", "1975"], answer: "1969", difficulty: 4 },
  { id: "science-01", category: "Science", prompt: "What is the chemical symbol for gold?", choices: ["Go", "Gd", "Au", "Ag"], answer: "Au", difficulty: 5 },
  { id: "sport-01", category: "Sport", prompt: "How many players from one team are on court in a standard basketball game?", choices: ["Four", "Five", "Six", "Seven"], answer: "Five", difficulty: 5 },
  { id: "music-01", category: "Music", prompt: "Which instrument has 88 keys in its standard modern form?", choices: ["Harp", "Piano", "Accordion", "Organ"], answer: "Piano", difficulty: 6 },
  { id: "tv-01", category: "Films and television", prompt: "What is the name of the coffee shop in the sitcom Friends?", choices: ["Central Perk", "Monk's Café", "The Peach Pit", "Luke's Diner"], answer: "Central Perk", difficulty: 6 },
  { id: "eighties-01", category: "1980s nostalgia", prompt: "Which handheld Nintendo system launched in 1989?", choices: ["Game Boy", "Nintendo DS", "Game Gear", "Switch"], answer: "Game Boy", difficulty: 6 },
  { id: "nineties-01", category: "1990s nostalgia", prompt: "Which virtual pet toy became a global craze in the late 1990s?", choices: ["Furby", "Tamagotchi", "Beanie Baby", "Polly Pocket"], answer: "Tamagotchi", difficulty: 6 },
  { id: "food-01", category: "Food and drink", prompt: "Which spice gives many traditional paellas their yellow colour?", choices: ["Paprika", "Saffron", "Turmeric", "Cumin"], answer: "Saffron", difficulty: 7 },
  { id: "nature-01", category: "Animals and nature", prompt: "What is the only mammal capable of true, sustained flight?", choices: ["Flying squirrel", "Bat", "Sugar glider", "Colugo"], answer: "Bat", difficulty: 7 },
  { id: "riddle-01", category: "Riddles and brain teasers", prompt: "What has a face and two hands but no arms or legs?", choices: ["A clock", "A scarecrow", "A painting", "A robot"], answer: "A clock", difficulty: 7 },
  { id: "celebrity-01", category: "Celebrity trivia", prompt: "Which actor played Jack in the 1997 film Titanic?", choices: ["Brad Pitt", "Leonardo DiCaprio", "Matt Damon", "Tom Cruise"], answer: "Leonardo DiCaprio", difficulty: 7 },
  { id: "xfilm-01", category: "Christmas Films", prompt: "In Home Alone, where is the McCallister family travelling for Christmas?", choices: ["London", "Paris", "Rome", "New York"], answer: "Paris", difficulty: 3 },
  { id: "xmusic-01", category: "Christmas Music", prompt: "Which singer recorded the festive hit 'All I Want for Christmas Is You'?", choices: ["Mariah Carey", "Whitney Houston", "Celine Dion", "Madonna"], answer: "Mariah Carey", difficulty: 3 },
  { id: "trick-01", category: "Family-friendly trick questions", prompt: "How many months have 28 days?", choices: ["One", "Two", "Eleven", "Twelve"], answer: "Twelve", difficulty: 8 },
  { id: "difficult-01", category: "Difficult General Knowledge", prompt: "What is the smallest prime number greater than 100?", choices: ["101", "103", "107", "109"], answer: "101", difficulty: 8 },
  { id: "impossible-01", category: "Impossible Questions", prompt: "What is the exact number of stars in the observable universe?", choices: ["About 10²²", "About 10²⁴", "About 10²⁶", "It is not known exactly"], answer: "It is not known exactly", difficulty: 10 },
  { id: "two-thousands-01", category: "2000s nostalgia", prompt: "Which social network launched in 2004 from a Harvard dorm room?", choices: ["Myspace", "Facebook", "Twitter", "LinkedIn"], answer: "Facebook", difficulty: 6 },
];

const punishmentStarts = [
  "Do a ridiculous catwalk", "Dance like a chicken", "Give a passionate speech to a cushion",
  "Pretend to be a reindeer", "Act out opening the worst present ever", "Perform a dramatic soap-opera death",
  "Sing one line of a Christmas tune", "Pretend to be a broken Christmas robot", "Give an acceptance speech to a potato",
  "Mime wrapping a wildly awkward present",
];
const punishmentStyles = [
  "in slow motion", "like an opera singer", "as if the floor is lava", "in your best pirate voice",
  "like a nature documentary narrator", "as if you have just won the lottery", "while pretending to be very posh",
  "like a sleepy penguin", "as if a tiny orchestra is accompanying you", "with the seriousness of a news reporter",
  "as if you are walking through a blizzard", "like a game-show host", "in a whisper", "with an imaginary microphone",
  "while keeping a completely straight face",
];
export const punishments = punishmentStarts.flatMap((start, i) =>
  punishmentStyles.map((style, j) => ({
    id: i * punishmentStyles.length + j + 1,
    tier: Math.ceil(((j + 1) * 10) / punishmentStyles.length),
    text: `${start} ${style}.`,
  }))
);
