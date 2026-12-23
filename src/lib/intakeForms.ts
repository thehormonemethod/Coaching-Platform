import type { Question } from './types'

// Sammie's three intake forms, brought over from HubFit with the same questions and options.

export const ONBOARDING_FORM: Question[] = [
  { id: 's_about', label: 'About you', type: 'section' },
  { id: 'dob', label: 'What is your date of birth?', type: 'date', required: true },
  { id: 'occupation', label: 'What is your occupation?', type: 'text' },
  { id: 'reasons', label: 'What are your reasons for wanting to start coaching?', type: 'long' },

  { id: 's_health', label: 'Your health', type: 'section' },
  { id: 'concerns', label: 'List your three main health concerns', type: 'long' },
  { id: 'treated', label: 'Please list any current health concerns you are being treated for', type: 'long' },
  { id: 'meds', label: 'Are you currently on any medications?', type: 'long' },
  { id: 'supps', label: 'What supplements are you currently taking? Please include the name and dose.', type: 'long', required: true },
  { id: 'surgeries', label: 'Have you had any medical procedures or surgeries in the last 10 years? If yes, please list them.', type: 'long' },

  { id: 's_check', label: 'Health check', type: 'section' },
  { id: 'hc_mood', label: 'Mood and brain. Tick any that relate to you.', type: 'multi', options: ['Addiction', 'ADHD', 'Anxiety', 'Depression', 'Mood swings', 'Memory problems', 'Headaches', 'Epilepsy', 'Eating disorder'] },
  { id: 'hc_metab', label: 'Metabolism and heart. Tick any that relate to you.', type: 'multi', options: ['Insulin resistance', 'Pre-diabetes', 'Diabetes', "Hypothyroid / Hashimoto's", 'Hyperthyroid', 'Elevated cholesterol', 'Blood pressure issues', 'Heart condition', "Weight that won't shift"] },
  { id: 'hc_gut', label: 'Gut and allergies. Tick any that relate to you.', type: 'multi', options: ['Coeliac disease or gluten intolerance', 'Food allergies', 'Food intolerances', 'Environmental allergies', "Crohn's", 'Ulcerative colitis', 'IBS'] },
  { id: 'hc_other', label: 'Anything else. Tick any that relate to you.', type: 'multi', options: ['Arthritis', 'Asthma', 'Autoimmune disease', 'Cancer', 'Infertility', 'Genetic disorder'] },

  { id: 's_hormones', label: 'Cycle and hormones', type: 'section' },
  { id: 'cycle_dx', label: 'Have you been told you have, or do you experience, any of the below? Tick all that apply.', type: 'multi', options: ['PCOS', 'Endometriosis', 'Ovarian cysts', 'Irregular cycles', 'Skipped periods', 'Heavy bleeds', 'PMS', 'Perimenopause', 'Menopause', 'Surgery on reproductive organs'] },
  { id: 'hormone_sx', label: 'Do you experience any of the below? Tick all that apply.', type: 'multi', options: ['Acne', 'Unwanted hair growth', 'Hair loss or thinning', 'Low libido', 'High libido', 'Fibrocystic breasts', 'Breast cancer', 'UTIs', 'Thrush or bacterial vaginosis'] },
  { id: 'first_period', label: 'How old were you when you got your first period?', type: 'text', required: true },
  { id: 'gyno', label: 'When was your last gynaecological exam?', type: 'text' },
  { id: 'pap', label: 'Have you had a recent Pap smear / cervical screening?', type: 'yesno', required: true },
  { id: 'pregnant', label: 'Are you currently pregnant?', type: 'one', required: true, options: ['Yes', 'No', 'Unsure'] },
  { id: 'breastfeeding', label: 'Are you currently breastfeeding?', type: 'yesno', required: true },
  { id: 'pregnancies', label: 'Have you been pregnant before? If so, how many pregnancies?', type: 'text', required: true },
  { id: 'children', label: 'How many children do you have?', type: 'text', required: true },
  { id: 'last_period', label: 'What was the first day of your last period?', hint: 'Day 1 is the first day of your bleed', type: 'date' },
  { id: 'cycle_length', label: 'How long are your cycles normally?', hint: 'e.g. 28 days', type: 'text', required: true },
  { id: 'pms', label: 'Do you get PMS? What are your cycles like?', type: 'long', required: true },
  { id: 'contraception', label: 'Are you currently using any hormonal contraception or HRT?', type: 'one', required: true, options: ['None', 'The pill', 'Hormonal IUD (e.g. Mirena)', 'Copper IUD', 'Implant', 'HRT', 'Other'] },

  { id: 's_life', label: 'Lifestyle', type: 'section' },
  { id: 'smoke', label: 'Do you smoke? If yes, how many and how often?', type: 'text', required: true },
  { id: 'alcohol', label: 'How many alcoholic drinks do you have per week?', type: 'text', required: true },
  { id: 'takeaway', label: 'How often do you have takeaway?', type: 'one', required: true, options: ['Rarely or never', '1 x week', '2 to 3 x week', '4+ x week'] },
  { id: 'coffee', label: 'How much coffee do you drink a day?', type: 'text', required: true },
  { id: 'water', label: 'How much water do you drink a day?', hint: 'Roughly, in litres or oz', type: 'text', required: true },
  { id: 'soft_drink', label: 'How much soft drink do you have a week?', type: 'text', required: true },
  { id: 'energy_drinks', label: 'Do you drink energy drinks? If so, how many per week?', type: 'text', required: true },
  { id: 'painkillers', label: 'Do you use pain killers like paracetamol or ibuprofen regularly? If so, how often?', type: 'text', required: true },
  { id: 'reflux', label: 'Do you use anything regularly to control acid reflux?', type: 'yesno', required: true },

  { id: 's_sleep', label: 'Sleep, stress and energy', type: 'section' },
  { id: 'sleep_hours', label: 'On average, how many hours of sleep do you get a night?', type: 'text', required: true },
  { id: 'sleep_quality', label: 'How would you rate your sleep quality?', hint: '1 = really poor, 10 = amazing', type: 'scale', required: true },
  { id: 'stress', label: 'How would you rate your stress levels right now?', hint: '1 = calm, 10 = completely overwhelmed', type: 'scale', required: true },
  { id: 'energy', label: 'How are your energy levels through the day?', hint: 'e.g. do you crash in the afternoon?', type: 'long', required: true },
  { id: 'digestion', label: 'How is your digestion? Tick any that apply.', type: 'multi', required: true, options: ['Bloating', 'Gas', 'Constipation', 'Diarrhoea', 'Reflux or heartburn', 'Irregular bowel movements', 'No issues'] },
  { id: 'self_care', label: 'What do you currently do for self-care or stress management?', type: 'long' },

  { id: 's_goals', label: 'Your goals', type: 'section' },
  { id: 'goal1', label: 'Goal 1: What is your goal, and why is it important to you?', type: 'long', required: true },
  { id: 'goal2', label: 'Goal 2: What is your goal, and why is it important to you?', type: 'long', required: true },
  { id: 'goal3', label: 'Goal 3: What is your goal, and why is it important to you?', type: 'long', required: true },
]

export const NUTRITION_FORM: Question[] = [
  { id: 'way_of_eating', label: 'Do you follow any particular way of eating?', type: 'multi', required: true, options: ['Paleo', 'Vegan', 'Vegetarian', 'Pescetarian', 'Low carb or keto', 'Carnivore', 'Gluten free', 'Dairy free', 'No specific diet', 'Other'] },
  { id: 'meals_per_day', label: 'How many meals do you eat a day?', type: 'number', required: true },
  { id: 'typical_day', label: 'Walk me through a typical day of eating: breakfast, lunch, dinner and snacks', type: 'long', required: true },
  { id: 'intolerances', label: 'Do you have any food intolerances or allergies?', type: 'long', required: true },
  { id: 'dislikes', label: "Are there any foods you don't eat, or really dislike?", type: 'long' },
  { id: 'favourites', label: 'What are your favourite foods?', type: 'long' },
  { id: 'cravings', label: 'When do you get cravings, and what for?', type: 'long' },
  { id: 'tried', label: 'What diets or approaches have you tried before, and what happened?', type: 'long' },
  { id: 'tracked', label: 'Have you tracked calories or macros before?', type: 'yesno' },
  { id: 'kitchen', label: 'How confident are you in the kitchen?', hint: '1 = not at all, 10 = very confident', type: 'scale' },
  { id: 'ed_history', label: "Do you have any history of eating disorders? If yes, please share what that history is, whether you've recovered, and how long it's been since your last episode.", type: 'long', required: true },
]

export const TRAINING_FORM: Question[] = [
  { id: 'train_often', label: 'How often do you currently train?', type: 'one', required: true, options: ['Not currently', '1 to 2 x week', '3 to 4 x week', '5+ x week'] },
  { id: 'train_type', label: 'What type of training do you do? Tick all that apply.', type: 'multi', required: true, options: ['Weight training', 'HIIT, F45 or FITSTOP', 'Gym classes', 'Cardio machines', 'Pilates or Barre', 'Running', 'Walking', 'Spin', 'CrossFit', 'Other'] },
  { id: 'train_week', label: 'What does a normal training week look like for you?', type: 'long', required: true },
  { id: 'train_where', label: 'Where will you train?', type: 'one', required: true, options: ['Commercial gym', 'Home gym', 'At home, no equipment', 'Outdoors'] },
  { id: 'train_days', label: 'How many days a week can you realistically commit to training?', type: 'one', required: true, options: ['2', '3', '4', '5+'] },
  { id: 'train_length', label: 'How long can you train for each session?', type: 'one', required: true, options: ['30 min', '45 min', '60 min', '60+ min'] },
  { id: 'weights_exp', label: 'How experienced are you with weight training?', type: 'one', required: true, options: ['Beginner', 'Some experience', 'Confident'] },
  { id: 'injuries', label: 'Do you have any injuries, pain or movement limitations I should know about?', type: 'long', required: true },
  { id: 'steps', label: 'Roughly how many steps do you do a day?', type: 'number' },
  { id: 'love_hate', label: 'What kind of training do you love, and what do you hate?', type: 'long' },
]

export const INTAKE_PRESETS = [
  { title: 'Client Onboarding Form', questions: ONBOARDING_FORM },
  { title: 'Nutrition Intake Form', questions: NUTRITION_FORM },
  { title: 'Training Intake Form', questions: TRAINING_FORM },
]
