from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pathlib import Path
import sqlite3, os, re

DB = Path(__file__).with_name("foodtech.db")
app = FastAPI(title="FoodTech Academic Hub API", version="2.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

COURSES = [
    ("Introduction to Food Science", ["Food Components","Water in Foods","Food Processing Basics"]),
    ("General Chemistry", ["Atomic Structure","Chemical Bonding","Acids and Bases"]),
    ("Basic Biology", ["Cell Biology","Microorganisms","Genetics"]),
    ("Mathematics for Food Technology", ["Algebra","Functions","Differentiation"]),
    ("Basic Physics", ["Mechanics","Heat","Electricity"]),
    ("Introductory Nutrition", ["Nutrients","Energy","Balanced Diet"]),
]
QUESTIONS = [
("Introduction to Food Science","Water in Foods","Which term describes water available for microbial growth and chemical reactions?",["Bound water","Water activity","Ash content","Moisture-free basis"],1,"Water activity measures the availability of water for microbial and chemical processes."),
("Introduction to Food Science","Food Processing Basics","What is blanching commonly used for before freezing vegetables?",["Increasing microbial load","Inactivating enzymes","Adding protein","Increasing water activity"],1,"Blanching helps inactivate enzymes that can cause quality deterioration."),
("General Chemistry","Acids and Bases","A solution with pH 3 is best described as:",["Acidic","Neutral","Basic","Always buffered"],0,"A pH below 7 is acidic."),
("Introductory Nutrition","Nutrients","Which nutrient provides about 4 kcal per gram?",["Protein","Fat","Water","Mineral"],0,"Protein provides approximately 4 kcal/g. Carbohydrate also provides about 4 kcal/g.")
]
def db():
    c=sqlite3.connect(DB); c.row_factory=sqlite3.Row; return c
def init():
    c=db()
    c.execute("CREATE TABLE IF NOT EXISTS courses(id INTEGER PRIMARY KEY,name TEXT UNIQUE)")
    c.execute("CREATE TABLE IF NOT EXISTS topics(id INTEGER PRIMARY KEY,course_id INTEGER, name TEXT)")
    c.execute("""CREATE TABLE IF NOT EXISTS questions(
      id INTEGER PRIMARY KEY,course_id INTEGER,topic TEXT,question TEXT,
      options TEXT,answer INTEGER,explanation TEXT)""")
    for name,topics in COURSES:
        c.execute("INSERT OR IGNORE INTO courses(name) VALUES(?)",(name,))
        cid=c.execute("SELECT id FROM courses WHERE name=?",(name,)).fetchone()["id"]
        for t in topics:
            if not c.execute("SELECT 1 FROM topics WHERE course_id=? AND name=?",(cid,t)).fetchone():
                c.execute("INSERT INTO topics(course_id,name) VALUES(?,?)",(cid,t))
    import json
    for course,topic,q,opts,ans,exp in QUESTIONS:
        cid=c.execute("SELECT id FROM courses WHERE name=?",(course,)).fetchone()["id"]
        if not c.execute("SELECT 1 FROM questions WHERE question=?",(q,)).fetchone():
            c.execute("INSERT INTO questions(course_id,topic,question,options,answer,explanation) VALUES(?,?,?,?,?,?)",
                      (cid,topic,q,json.dumps(opts),ans,exp))
    c.commit(); c.close()
init()

@app.get("/api/health")
def health(): return {"status":"ok","version":"2.0.0"}

@app.get("/api/bootstrap")
def bootstrap():
    import json
    c=db()
    courses=[]
    for r in c.execute("SELECT * FROM courses ORDER BY id"):
        topics=[x["name"] for x in c.execute("SELECT name FROM topics WHERE course_id=? ORDER BY id",(r["id"],))]
        qs=[]
        for q in c.execute("SELECT * FROM questions WHERE course_id=? ORDER BY id",(r["id"],)):
            qs.append({"topic":q["topic"],"q":q["question"],"options":json.loads(q["options"]),"answer":q["answer"],"explanation":q["explanation"]})
        courses.append({"id":r["id"],"name":r["name"],"topics":topics,"questions":qs})
    c.close(); return {"courses":courses}

class TutorRequest(BaseModel):
    question: str

def retrieve(question, limit=5):
    """Simple V2 retrieval layer. Replace/extend with embeddings for production."""
    terms=set(re.findall(r"[a-zA-Z0-9]+", question.lower()))
    c=db(); rows=c.execute("SELECT q.*,c.name course FROM questions q JOIN courses c ON c.id=q.course_id").fetchall(); c.close()
    scored=[]
    for r in rows:
        hay=(r["course"]+" "+r["topic"]+" "+r["question"]+" "+r["explanation"]).lower()
        score=sum(1 for t in terms if len(t)>2 and t in hay)
        if score: scored.append((score,r))
    scored.sort(key=lambda x:x[0],reverse=True)
    return [r for _,r in scored[:limit]]

def ai_answer(question, context):
    """Optional real-model hook. Set OPENAI_API_KEY and install openai to enable it."""
    key=os.getenv("OPENAI_API_KEY")
    if not key:
        if context:
            r=context[0]
            return (f"Based on the FoodTech Academic Hub knowledge base, the closest relevant topic is "
                    f"{r['course']} — {r['topic']}.\n\n{r['explanation']}\n\n"
                    "For a deeper answer, connect an AI model through OPENAI_API_KEY. "
                    "The retrieval layer is already in place so the model can receive database context.")
        return ("I can handle general academic questions once the AI model is connected. "
                "No close match was found in the current academic database.")
    try:
        from openai import OpenAI
        client=OpenAI(api_key=key)
        context_text="\n\n".join(f"Course: {r['course']}\nTopic: {r['topic']}\nQ: {r['question']}\nExplanation: {r['explanation']}" for r in context)
        prompt=("You are the FoodTech Academic Hub Tutor. Answer the student's question clearly and accurately. "
                "Use the supplied database context when relevant, but do not claim it is official unless the context says so. "
                "If the database does not contain the answer, use general academic knowledge and say so briefly.\n\n"
                f"DATABASE CONTEXT:\n{context_text or '[No matching database content]'}")
        resp=client.responses.create(model=os.getenv("OPENAI_MODEL","gpt-5-mini"),input=[{"role":"system","content":prompt},{"role":"user","content":question}])
        return resp.output_text
    except Exception as e:
        if context: return context[0]["explanation"]
        return "The AI model could not be reached. Check the API configuration."

@app.post("/api/tutor")
def tutor(req:TutorRequest):
    context=retrieve(req.question)
    answer=ai_answer(req.question,context)
    return {"answer":answer,"sources":[f"{r['course']} — {r['topic']}" for r in context]}
