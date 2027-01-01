// The general aptitude paper: three sections, each question tagged with its topic so
// the scorecard can name the areas a student is weak in.
// Tuple form keeps the file compact: [topic, prompt, [options], answerIndex].
export const APTITUDE_SECTIONS = ['Quant', 'Logical', 'Verbal'];

/** Minutes each section gets. The section clock only runs while that section is open. */
export const SECTION_MINUTES = { Quant: 10, Logical: 10, Verbal: 8 };

export const APTITUDE_BANK = {
  Quant: [
    ['Percentages', 'A shirt costs Rs 800 after a 20% discount. What was the marked price?', ['Rs 960', 'Rs 1000', 'Rs 1040', 'Rs 900'], 1],
    ['Percentages', 'If 15% of a number is 45, what is the number?', ['250', '300', '320', '360'], 1],
    ['Ratios', 'Two numbers are in the ratio 3:5 and their sum is 64. What is the larger number?', ['24', '32', '40', '44'], 2],
    ['Ratios', 'If a:b = 2:3 and b:c = 4:5, what is a:c?', ['8:15', '2:5', '3:4', '4:9'], 0],
    ['Averages', 'The average of five numbers is 18. If one number, 10, is removed, what is the new average?', ['18', '19', '20', '21'], 2],
    ['Averages', 'A student scores 60, 72 and 78 in three tests. What must they score in the fourth to average 72?', ['74', '76', '78', '80'], 2],
    ['Time and speed', 'A train covers 180 km in 2.5 hours. What is its speed in km/h?', ['68', '72', '75', '80'], 1],
    ['Time and speed', 'A car travels 60 km at 40 km/h and returns at 60 km/h. What is the average speed for the whole trip?', ['48 km/h', '50 km/h', '52 km/h', '45 km/h'], 0],
    ['Profit and loss', 'An item bought for Rs 400 is sold for Rs 500. What is the profit percentage?', ['20%', '25%', '30%', '15%'], 1],
    ['Profit and loss', 'A shopkeeper marks goods 40% above cost and gives a 25% discount. What is the profit percentage?', ['5%', '10%', '15%', '20%'], 0],
    ['Simple interest', 'What is the simple interest on Rs 5000 at 8% per year for 3 years?', ['Rs 1000', 'Rs 1200', 'Rs 1300', 'Rs 1500'], 1],
    ['Compound interest', 'Rs 1000 grows at 10% compounded yearly. What is the amount after two years?', ['Rs 1200', 'Rs 1210', 'Rs 1100', 'Rs 1220'], 1],
    ['Number series', 'What comes next: 2, 6, 12, 20, 30, ?', ['36', '40', '42', '44'], 2],
    ['Number series', 'What comes next: 3, 9, 27, 81, ?', ['162', '216', '243', '324'], 2],
    ['Mixtures', 'A 40 litre mixture is 25% milk. How much milk must be added to make it 50% milk?', ['10 litres', '15 litres', '20 litres', '25 litres'], 2],
    ['Work and time', 'A can finish a job in 12 days and B in 24 days. Working together, how long do they take?', ['6 days', '8 days', '9 days', '10 days'], 1],
    ['Permutation and combination', 'In how many ways can 3 people be seated in 5 chairs?', ['10', '20', '60', '120'], 2],
    ['Probability', 'A fair die is rolled once. What is the probability of an even number?', ['1/6', '1/3', '1/2', '2/3'], 2],
  ],
  Logical: [
    ['Series', 'Find the missing term: 1, 4, 9, 16, ?, 36', ['20', '25', '30', '32'], 1],
    ['Series', 'Find the missing letter: A, C, F, J, ?', ['M', 'N', 'O', 'P'], 2],
    ['Series', 'What comes next: 5, 11, 23, 47, ?', ['93', '95', '97', '99'], 1],
    ['Analogy', 'Doctor is to hospital as teacher is to ?', ['student', 'school', 'book', 'exam'], 1],
    ['Analogy', 'Pen is to write as knife is to ?', ['sharp', 'cut', 'steel', 'kitchen'], 1],
    ['Coding-decoding', 'If CAT is coded as DBU, how is DOG coded?', ['EPH', 'EPI', 'FPH', 'DPH'], 0],
    ['Coding-decoding', 'In a code, 3 means red, 5 means blue and 35 means red blue. What does 53 mean?', ['blue red', 'red red', 'blue blue', 'nothing'], 0],
    ['Blood relations', 'Pointing to a man, Rina said, "He is the son of my mother." Who is he?', ['her father', 'her brother', 'her uncle', 'her cousin'], 1],
    ['Blood relations', "A is B's father. C is B's sister. How is A related to C?", ['brother', 'father', 'uncle', 'grandfather'], 1],
    ['Direction sense', 'A man walks 5 km north, turns right and walks 3 km, then turns right and walks 5 km. Where is he from the start?', ['3 km east', '3 km west', '5 km north', '2 km east'], 0],
    ['Direction sense', 'Facing north, you turn 90 degrees clockwise twice. Which way are you facing?', ['north', 'south', 'east', 'west'], 1],
    ['Seating', 'Five friends sit in a row. P is left of Q, R is right of Q, S is left of P. Who is leftmost?', ['P', 'Q', 'R', 'S'], 3],
    ['Syllogism', 'All roses are flowers. Some flowers fade quickly. Which follows?', ['All roses fade quickly', 'Some roses fade quickly', 'No rose fades quickly', 'None of these follows'], 3],
    ['Syllogism', 'No cats are dogs. All dogs are animals. Which follows?', ['No cats are animals', 'Some animals are dogs', 'All animals are dogs', 'No dogs are animals'], 1],
    ['Odd one out', 'Which does not belong: square, circle, triangle, rectangle?', ['square', 'circle', 'triangle', 'rectangle'], 1],
    ['Odd one out', 'Which does not belong: 4, 9, 16, 20, 25?', ['9', '16', '20', '25'], 2],
    ['Clock', 'At 3:30, what is the angle between the hour and minute hands?', ['75 degrees', '80 degrees', '85 degrees', '90 degrees'], 0],
    ['Calendar', 'If 1 January 2027 is a Friday, what day is 1 February 2027?', ['Sunday', 'Monday', 'Tuesday', 'Wednesday'], 1],
  ],
  Verbal: [
    ['Synonyms', 'Choose the word closest in meaning to "brief".', ['long', 'short', 'angry', 'bright'], 1],
    ['Synonyms', 'Choose the word closest in meaning to "diligent".', ['lazy', 'hardworking', 'careless', 'slow'], 1],
    ['Antonyms', 'Choose the word opposite in meaning to "expand".', ['grow', 'contract', 'stretch', 'widen'], 1],
    ['Antonyms', 'Choose the word opposite in meaning to "scarce".', ['rare', 'plentiful', 'limited', 'small'], 1],
    ['Grammar', 'Choose the correct sentence.', ['She do not like tea.', 'She does not likes tea.', 'She does not like tea.', 'She not like tea.'], 2],
    ['Grammar', 'Fill in: Neither the manager nor the clerks ___ present.', ['was', 'were', 'is', 'has'], 1],
    ['Grammar', 'Choose the correct preposition: He is good ___ mathematics.', ['in', 'at', 'on', 'for'], 1],
    ['Grammar', 'Pick the correct form: If I ___ known, I would have called.', ['have', 'had', 'has', 'would'], 1],
    ['Vocabulary', 'What does "to be on the same page" mean in a meeting?', ['to agree on the plan', 'to read the same document', 'to arrive together', 'to be confused'], 0],
    ['Vocabulary', 'Choose the word that means "a short summary".', ['abstract', 'prologue', 'index', 'appendix'], 0],
    ['Spelling', 'Which spelling is correct?', ['accomodate', 'acommodate', 'accommodate', 'acomodate'], 2],
    ['Sentence completion', 'The report was ___ enough for the committee to act on it the same day.', ['vague', 'conclusive', 'lengthy', 'optional'], 1],
    ['Sentence completion', 'Despite the rain, the match continued ___ the players were soaked.', ['because', 'although', 'unless', 'so that'], 1],
    ['Idioms', 'What does "to bite the bullet" mean?', ['to avoid a problem', 'to face something difficult bravely', 'to speak angrily', 'to eat quickly'], 1],
    ['Idioms', 'What does "once in a blue moon" mean?', ['very often', 'very rarely', 'every month', 'at night'], 1],
    ['Reading comprehension', 'Passage: "The placement cell runs mock interviews every week. Students who attend three or more are twice as likely to clear a technical round." What does the passage suggest?', ['Mock interviews guarantee an offer', 'Attending mock interviews is linked to clearing rounds', 'Students dislike mock interviews', 'Technical rounds are easy'], 1],
    ['Reading comprehension', 'Passage: "Recruiters say the biggest gap is not coding but explaining decisions." The main point is that', ['coding does not matter', 'communication about choices matters', 'recruiters prefer silence', 'students code too much'], 1],
    ['Reading comprehension', 'Passage: "The cell publishes a shortlist within 48 hours of a drive closing." This tells us', ['shortlists take longer than two days', 'shortlists are published within two days', 'the cell never publishes shortlists', 'drives never close'], 1],
  ],
};

/** Flat list with a stable id per question, used by the paper route and the grader. */
export const APTITUDE_QUESTIONS = APTITUDE_SECTIONS.flatMap((section) =>
  APTITUDE_BANK[section].map((row, index) => ({
    id: `${section}-${index + 1}`,
    section,
    topic: row[0],
    prompt: row[1],
    options: row[2],
    answer: row[3],
  })),
);

export const findAptitudeQuestion = (id) => APTITUDE_QUESTIONS.find((q) => q.id === id) || null;
