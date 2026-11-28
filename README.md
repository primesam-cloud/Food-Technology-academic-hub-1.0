# FoodTech Academic Hub V3

A complete foundation for a mobile-first Food Technology academic platform.

## What V3 includes
- Student registration and login
- Secure admin login
- Course -> topic -> question content model
- Practice questions with instant feedback
- Mock exam generator with course/topic/difficulty/count controls
- Recorded mock attempts and student progress
- Student leaderboard
- AI Tutor with database-first retrieval and optional OpenAI integration
- Admin dashboard and platform statistics
- Student directory with account information and performance averages
- Per-student performance breakdown and attempt history
- Course/topic/question CRUD
- CSV bulk question import
- Announcement management
- Resource management
- PostgreSQL support through DATABASE_URL; SQLite fallback for development

## Production environment variables
- DATABASE_URL = PostgreSQL connection string
- JWT_SECRET = long random secret
- ADMIN_EMAIL = first admin email
- ADMIN_PASSWORD = first admin password
- FRONTEND_ORIGIN = GitHub Pages URL (or comma-separated allowed origins)
- OPENAI_API_KEY = optional AI key
- OPENAI_MODEL = optional model name, defaults to gpt-5-mini

## CSV format
Headers:
course,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation,difficulty

correct_answer is zero-based: A=0, B=1, C=2, D=3.

## Important
SQLite is suitable for development. For a deployed Render service where admin-entered content must survive restarts/redeploys, connect the service to persistent PostgreSQL via DATABASE_URL.
