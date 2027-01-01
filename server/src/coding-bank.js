// Coding problems for the split-screen practice page.
// Every problem uses one contract: the student's code must define solve(input),
// where input is a string, and solve returns the answer as a string or number.
// The sample cases are shown to the student. judgeInput / expectedOutput are the
// hidden case used by Submit and are never sent to the browser.
export const CODING_LANGUAGES = ['javascript', 'cpp', 'java', 'python'];

export const LANGUAGE_LABELS = {
  javascript: 'JavaScript',
  cpp: 'C++',
  java: 'Java',
  python: 'Python',
};

const starters = {
  javascript: (name) => `function solve(input) {\n  // ${name}\n  return '';\n}\n`,
  cpp: () => `#include <bits/stdc++.h>\nusing namespace std;\n\nstring solve(string input) {\n    // your code here\n    return "";\n}\n`,
  java: () => `class Solution {\n    static String solve(String input) {\n        // your code here\n        return "";\n    }\n}\n`,
  python: () => `def solve(input: str) -> str:\n    # your code here\n    return ""\n`,
};

export const CODING_PROBLEMS = [
  {
    id: 'reverse-string',
    title: 'Reverse a string',
    difficulty: 'Easy',
    statement:
      'Read the input string and return it reversed, character for character. Spaces and punctuation stay where they are, only the order changes.',
    constraints: ['1 <= length of input <= 1000', 'The input may contain spaces and punctuation', 'Return the reversed string with no extra trimming'],
    samples: [
      { input: 'placement', output: 'tnemecalp' },
      { input: 'campus 2027', output: '7202 supmac' },
    ],
    judgeInput: 'general aptitude',
    expectedOutput: 'edutitpa lareneg',
  },
  {
    id: 'count-vowels',
    title: 'Count the vowels',
    difficulty: 'Easy',
    statement:
      'Count how many vowels (a, e, i, o, u, in either case) appear in the input string. Return the count as a number.',
    constraints: ['1 <= length of input <= 1000', 'Only English vowels count', 'Return an integer'],
    samples: [
      { input: 'Campus Placement', output: '5' },
      { input: 'rhythm', output: '0' },
    ],
    judgeInput: 'Technical Interview Round',
    expectedOutput: '9',
  },
  {
    id: 'two-sum',
    title: 'Two sum indices',
    difficulty: 'Medium',
    statement:
      'The input looks like "nums=2,7,11,15 target=9". Find the two positions in nums whose values add up to target and return them as "i j" with the smaller index first. Exactly one answer exists.',
    constraints: ['2 <= number of values <= 10000', 'Each value appears once', 'Return two indices separated by a single space'],
    samples: [
      { input: 'nums=2,7,11,15 target=9', output: '0 1' },
      { input: 'nums=3,2,4 target=6', output: '1 2' },
    ],
    judgeInput: 'nums=5,1,8,3 target=11',
    expectedOutput: '2 3',
  },
  {
    id: 'fizz-buzz',
    title: 'Fizz buzz',
    difficulty: 'Easy',
    statement:
      'The input is a single number n. Build the classic list from 1 to n: "Fizz" for multiples of 3, "Buzz" for multiples of 5, "FizzBuzz" for multiples of both, and the number itself otherwise. Join the items with single spaces.',
    constraints: ['1 <= n <= 1000', 'Join the items with one space, no trailing space'],
    samples: [
      { input: '5', output: '1 2 Fizz 4 Buzz' },
      { input: '15', output: '1 2 Fizz 4 Buzz Fizz 7 8 Fizz Buzz 11 Fizz 13 14 FizzBuzz' },
    ],
    judgeInput: '20',
    expectedOutput: '1 2 Fizz 4 Buzz Fizz 7 8 Fizz Buzz 11 Fizz 13 14 FizzBuzz 16 17 Fizz 19 Buzz',
  },
  {
    id: 'palindrome-check',
    title: 'Palindrome check',
    difficulty: 'Easy',
    statement:
      'Return "true" if the input reads the same forwards and backwards, ignoring case and spaces, and "false" otherwise.',
    constraints: ['1 <= length of input <= 1000', 'Ignore case and spaces', 'Return exactly true or false in lowercase'],
    samples: [
      { input: 'racecar', output: 'true' },
      { input: 'Never odd or even', output: 'true' },
    ],
    judgeInput: 'placement cell',
    expectedOutput: 'false',
  },
];

/** A problem as the browser sees it: samples in, judge case and answer out. */
export const publicProblem = (problem) => ({
  id: problem.id,
  title: problem.title,
  difficulty: problem.difficulty,
  statement: problem.statement,
  constraints: problem.constraints,
  samples: problem.samples,
  // Used by Submit. Sent with the problem so the browser can compare a real
  // JavaScript run against it; the page never renders it.
  submitCase: { input: problem.judgeInput, output: problem.expectedOutput },
  starterCode: Object.fromEntries(CODING_LANGUAGES.map((lang) => [lang, starters[lang](problem.title)])),
});

export const findProblem = (id) => CODING_PROBLEMS.find((p) => p.id === id) || null;
