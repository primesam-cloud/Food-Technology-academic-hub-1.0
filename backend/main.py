import os, csv, io, random, secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr
from sqlalchemy import create_engine, String, Text, Integer, Boolean, DateTime, ForeignKey, Float, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker, Session
from passlib.context import CryptContext
import jwt

try:
    from openai import OpenAI
except Exception:
    OpenAI = None

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./foodtech.db")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len("postgres://"):]
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len("postgresql://"):]

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

class Base(DeclarativeBase): pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(180), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="student")
    level: Mapped[str] = mapped_column(String(30), default="100 Level")
    department: Mapped[str] = mapped_column(String(160), default="Food Technology")
    matric_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class Course(Base):
    __tablename__ = "courses"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="")
    level: Mapped[str] = mapped_column(String(30), default="100 Level")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    topics = relationship("Topic", back_populates="course", cascade="all, delete-orphan")

class Topic(Base):
    __tablename__ = "topics"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="")
    course = relationship("Course", back_populates="topics")
    questions = relationship("Question", back_populates="topic", cascade="all, delete-orphan")

class Question(Base):
    __tablename__ = "questions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"))
    topic_id: Mapped[int] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"))
    question: Mapped[str] = mapped_column(Text)
    option_a: Mapped[str] = mapped_column(Text)
    option_b: Mapped[str] = mapped_column(Text)
    option_c: Mapped[str] = mapped_column(Text)
    option_d: Mapped[str] = mapped_column(Text)
    correct_answer: Mapped[int] = mapped_column(Integer)
    explanation: Mapped[str] = mapped_column(Text, default="")
    difficulty: Mapped[str] = mapped_column(String(20), default="medium")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    topic = relationship("Topic", back_populates="questions")

class Attempt(Base):
    __tablename__ = "attempts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(20), default="mock")
    course_id: Mapped[Optional[int]] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"), nullable=True)
    score: Mapped[float] = mapped_column(Float, default=0)
    total: Mapped[int] = mapped_column(Integer, default=0)
    percentage: Mapped[float] = mapped_column(Float, default=0)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class AttemptAnswer(Base):
    __tablename__ = "attempt_answers"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    attempt_id: Mapped[int] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"))
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"))
    selected_answer: Mapped[int] = mapped_column(Integer)
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False)

class Announcement(Base):
    __tablename__ = "announcements"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class Resource(Base):
    __tablename__ = "resources"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    url: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

Base.metadata.create_all(engine)
pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")
JWT_SECRET = os.getenv("JWT_SECRET", secrets.token_urlsafe(32))
JWT_ALG = "HS256"

app = FastAPI(title="FoodTech Academic Hub V3", version="3.0.0")
origins = [x.strip() for x in os.getenv("FRONTEND_ORIGIN", "*").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

def db():
    s = SessionLocal()
    try: yield s
    finally: s.close()

def token_for(user: User):
    payload = {"sub": str(user.id), "role": user.role, "exp": datetime.now(timezone.utc)+timedelta(days=7)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)

def current_user(token: str = Query(None), db: Session = Depends(db)):
    # Bearer token is handled manually through a header dependency below.
    raise HTTPException(401, "Authentication required")

from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
bearer = HTTPBearer(auto_error=False)
def auth_user(creds: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(db)):
    if not creds: raise HTTPException(401, "Authentication required")
    try: data = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALG])
    except Exception: raise HTTPException(401, "Invalid or expired session")
    u = db.get(User, int(data["sub"]))
    if not u or not u.is_active: raise HTTPException(401, "Account unavailable")
    return u

def admin_only(u: User = Depends(auth_user)):
    if u.role != "admin": raise HTTPException(403, "Admin access required")
    return u

def qdict(q: Question, include_answer=False):
    d={"id":q.id,"course_id":q.course_id,"topic_id":q.topic_id,"question":q.question,"options":[q.option_a,q.option_b,q.option_c,q.option_d],"difficulty":q.difficulty,"explanation":q.explanation}
    if include_answer: d["correct_answer"]=q.correct_answer
    return d

def seed(db: Session):
    if db.query(Course).count()==0:
        samples=[
          ("FST101","Introduction to Food Science","Foundations of food science, composition, processing and quality."),
          ("CHM101","General Chemistry","Atomic structure, bonding, acids, bases and basic chemistry."),
          ("BIO101","Basic Biology","Cells, microorganisms, genetics and biological foundations."),
          ("MTH101","Mathematics for Food Technology","Algebra, functions, differentiation and quantitative skills."),
          ("PHY101","Basic Physics","Mechanics, heat, electricity and physical principles."),
          ("NUT101","Introductory Nutrition","Nutrients, energy, balanced diets and human nutrition."),
        ]
        for code,title,desc in samples:
            c=Course(code=code,title=title,description=desc); db.add(c); db.flush()
            topics={
              "FST101":["Food Components","Water in Foods","Food Processing Basics"],
              "CHM101":["Atomic Structure","Chemical Bonding","Acids and Bases"],
              "BIO101":["Cell Biology","Microorganisms","Genetics"],
              "MTH101":["Algebra","Functions","Differentiation"],
              "PHY101":["Mechanics","Heat","Electricity"],
              "NUT101":["Nutrients","Energy","Balanced Diet"],
            }[code]
            for t in topics: db.add(Topic(course_id=c.id,title=t))
        db.commit()
    if db.query(Question).count()==0:
        topic=db.query(Topic).first(); course=db.get(Course,topic.course_id)
        samples=[
          ("Which nutrient is primarily responsible for tissue growth and repair?",["Protein","Water","Mineral salts","Dietary fibre"],0,"Protein supplies amino acids needed for growth and tissue repair.","easy"),
          ("Water activity is most closely related to the availability of water for chemical and microbial processes.",["True","False","Only in frozen foods","Only in oils"],0,"Water activity describes the availability of water in a food system.","easy"),
          ("Which process is commonly used to reduce microbial load in milk without severe quality damage?",["Pasteurization","Caramelization","Fermentation only","Dry ashing"],0,"Pasteurization uses controlled heat to reduce pathogens and spoilage organisms.","medium"),
        ]
        for text,opts,ans,exp,diff in samples:
            db.add(Question(course_id=course.id,topic_id=topic.id,question=text,option_a=opts[0],option_b=opts[1],option_c=opts[2],option_d=opts[3],correct_answer=ans,explanation=exp,difficulty=diff))
        db.commit()
    if not db.query(User).filter(User.role=="admin").first():
        email=os.getenv("ADMIN_EMAIL","admin@foodtech.local"); password=os.getenv("ADMIN_PASSWORD","ChangeMe123!")
        db.add(User(name="Platform Administrator",email=email.lower(),password_hash=pwd.hash(password),role="admin")); db.commit()

with SessionLocal() as s: seed(s)

class RegisterIn(BaseModel):
    name:str; email:EmailStr; password:str; level:str="100 Level"; department:str="Food Technology"; matric_no:Optional[str]=None
class LoginIn(BaseModel): email:EmailStr; password:str
class CourseIn(BaseModel): code:str; title:str; description:str=""; level:str="100 Level"
class TopicIn(BaseModel): course_id:int; title:str; description:str=""
class QuestionIn(BaseModel):
    course_id:int; topic_id:int; question:str; option_a:str; option_b:str; option_c:str; option_d:str; correct_answer:int; explanation:str=""; difficulty:str="medium"
class MockIn(BaseModel): course_id:Optional[int]=None; topic_id:Optional[int]=None; difficulty:Optional[str]=None; count:int=10; duration_minutes:int=20
class SubmitIn(BaseModel): answers:dict[str,int]; duration_seconds:int=0; course_id:Optional[int]=None
class TutorIn(BaseModel): message:str
class AnnouncementIn(BaseModel): title:str; body:str
class ResourceIn(BaseModel): title:str; url:str; description:str=""

@app.get("/api/health")
def health(): return {"status":"ok","version":"3.0.0"}

@app.post("/api/auth/register")
def register(x:RegisterIn, db:Session=Depends(db)):
    if len(x.password)<6: raise HTTPException(400,"Password must be at least 6 characters")
    if db.query(User).filter(func.lower(User.email)==x.email.lower()).first(): raise HTTPException(409,"Email already registered")
    if x.matric_no and db.query(User).filter(User.matric_no==x.matric_no).first(): raise HTTPException(409,"Matric number already registered")
    u=User(name=x.name.strip(),email=x.email.lower(),password_hash=pwd.hash(x.password),level=x.level,department=x.department,matric_no=x.matric_no)
    db.add(u); db.commit(); db.refresh(u)
    return {"token":token_for(u),"user":{"id":u.id,"name":u.name,"email":u.email,"role":u.role,"level":u.level,"matric_no":u.matric_no}}

@app.post("/api/auth/login")
def login(x:LoginIn, db:Session=Depends(db)):
    u=db.query(User).filter(func.lower(User.email)==x.email.lower()).first()
    if not u or not pwd.verify(x.password,u.password_hash): raise HTTPException(401,"Invalid email or password")
    return {"token":token_for(u),"user":{"id":u.id,"name":u.name,"email":u.email,"role":u.role,"level":u.level,"matric_no":u.matric_no}}

@app.get("/api/me")
def me(u:User=Depends(auth_user)): return {"id":u.id,"name":u.name,"email":u.email,"role":u.role,"level":u.level,"department":u.department,"matric_no":u.matric_no}

@app.get("/api/bootstrap")
def bootstrap(db:Session=Depends(db)):
    courses=db.query(Course).filter(Course.is_active==True).all()
    return {"courses":[{"id":c.id,"code":c.code,"title":c.title,"description":c.description,"level":c.level,"topics":[{"id":t.id,"title":t.title,"description":t.description,"question_count":len(t.questions)} for t in c.topics]} for c in courses],"announcements":[{"id":a.id,"title":a.title,"body":a.body,"created_at":a.created_at.isoformat()} for a in db.query(Announcement).order_by(Announcement.created_at.desc()).limit(10)],"resources":[{"id":r.id,"title":r.title,"url":r.url,"description":r.description} for r in db.query(Resource).order_by(Resource.created_at.desc()).limit(20)]}

@app.get("/api/questions")
def questions(course_id:Optional[int]=None,topic_id:Optional[int]=None,difficulty:Optional[str]=None,limit:int=50,db:Session=Depends(db)):
    q=db.query(Question).filter(Question.is_active==True)
    if course_id:q=q.filter(Question.course_id==course_id)
    if topic_id:q=q.filter(Question.topic_id==topic_id)
    if difficulty:q=q.filter(Question.difficulty==difficulty)
    rows=q.limit(min(limit,200)).all(); return [qdict(x) for x in rows]

@app.get("/api/practice")
def practice(course_id:Optional[int]=None,topic_id:Optional[int]=None,difficulty:Optional[str]=None,limit:int=10,db:Session=Depends(db),u:User=Depends(auth_user)):
    q=db.query(Question).filter(Question.is_active==True)
    if course_id:q=q.filter(Question.course_id==course_id)
    if topic_id:q=q.filter(Question.topic_id==topic_id)
    if difficulty:q=q.filter(Question.difficulty==difficulty)
    rows=q.all(); random.shuffle(rows); return {"questions":[qdict(x, True) for x in rows[:max(1,min(limit,50))]]}

@app.post("/api/mock/generate")
def mock_generate(x:MockIn,db:Session=Depends(db),u:User=Depends(auth_user)):
    q=db.query(Question).filter(Question.is_active==True)
    if x.course_id:q=q.filter(Question.course_id==x.course_id)
    if x.topic_id:q=q.filter(Question.topic_id==x.topic_id)
    if x.difficulty:q=q.filter(Question.difficulty==x.difficulty)
    rows=q.all(); random.shuffle(rows); rows=rows[:max(1,min(x.count,100))]
    return {"duration_minutes":x.duration_minutes,"questions":[qdict(z) for z in rows]}

@app.post("/api/mock/submit")
def mock_submit(x:SubmitIn,db:Session=Depends(db),u:User=Depends(auth_user)):
    ids=[int(k) for k in x.answers.keys()]; qs=db.query(Question).filter(Question.id.in_(ids)).all(); by={q.id:q for q in qs}
    total=len(ids); correct=0; details=[]
    for qid in ids:
        q=by.get(qid); selected=x.answers[str(qid)] if str(qid) in x.answers else -1
        ok=bool(q and selected==q.correct_answer)
        correct+=int(ok)
        if q: details.append({"id":q.id,"selected":selected,"correct_answer":q.correct_answer,"is_correct":ok,"explanation":q.explanation})
    pct=round((correct/total*100),2) if total else 0
    a=Attempt(user_id=u.id,kind="mock",course_id=x.course_id,score=correct,total=total,percentage=pct,duration_seconds=x.duration_seconds)
    db.add(a); db.flush()
    for d in details: db.add(AttemptAnswer(attempt_id=a.id,question_id=d["id"],selected_answer=d["selected"],is_correct=d["is_correct"]))
    db.commit(); return {"attempt_id":a.id,"score":correct,"total":total,"percentage":pct,"details":details}

@app.get("/api/progress")
def progress(db:Session=Depends(db),u:User=Depends(auth_user)):
    attempts=db.query(Attempt).filter(Attempt.user_id==u.id).order_by(Attempt.created_at.desc()).all()
    avg=round(sum(a.percentage for a in attempts)/len(attempts),2) if attempts else 0
    return {"attempts":[{"id":a.id,"kind":a.kind,"score":a.score,"total":a.total,"percentage":a.percentage,"created_at":a.created_at.isoformat()} for a in attempts[:50]],"average":avg,"total_attempts":len(attempts)}

@app.get("/api/leaderboard")
def leaderboard(db:Session=Depends(db)):
    rows=db.query(User,func.avg(Attempt.percentage).label("avg"),func.count(Attempt.id).label("attempts")).join(Attempt,Attempt.user_id==User.id).filter(User.role=="student").group_by(User.id).order_by(func.avg(Attempt.percentage).desc()).limit(20).all()
    return [{"name":u.name,"average":round(float(avg or 0),2),"attempts":attempts} for u,avg,attempts in rows]

@app.post("/api/tutor")
def tutor(x:TutorIn,db:Session=Depends(db),u:User=Depends(auth_user)):
    text=x.message.strip(); words=[w.lower() for w in text.split() if len(w)>2]
    qs=db.query(Question).filter(Question.is_active==True).all(); ranked=[]
    for q in qs:
        hay=(q.question+" "+q.explanation).lower(); score=sum(1 for w in words if w in hay)
        if score: ranked.append((score,q))
    ranked.sort(key=lambda z:z[0],reverse=True); refs=ranked[:3]
    context="\n".join(f"Q: {q.question}\nExplanation: {q.explanation}" for _,q in refs)
    key=os.getenv("OPENAI_API_KEY")
    if key and OpenAI:
        try:
            client=OpenAI(api_key=key); model=os.getenv("OPENAI_MODEL","gpt-5-mini")
            prompt=f"You are the FoodTech Academic Hub tutor. Answer clearly for a 100-level Food Technology student. Prefer the platform knowledge below when relevant.\n\nPlatform knowledge:\n{context}\n\nStudent: {text}"
            r=client.responses.create(model=model,input=prompt)
            return {"answer":r.output_text,"grounded":bool(context)}
        except Exception:
            pass
    if refs: return {"answer":"Here is the most relevant explanation from the academic hub:\n\n"+refs[0][1].explanation,"grounded":True}
    return {"answer":"I can help with Food Technology, science, mathematics and study strategy. For the best answer, add relevant course questions to the hub or connect an OpenAI API key for broader AI tutoring.","grounded":False}

# Admin CRUD / oversight
@app.get("/api/admin/stats")
def admin_stats(db:Session=Depends(db),u:User=Depends(admin_only)):
    students=db.query(User).filter(User.role=="student").count(); courses=db.query(Course).count(); topics=db.query(Topic).count(); questions=db.query(Question).count(); attempts=db.query(Attempt).count()
    avg=db.query(func.avg(Attempt.percentage)).scalar() or 0
    return {"students":students,"courses":courses,"topics":topics,"questions":questions,"attempts":attempts,"average":round(float(avg),2)}

@app.get("/api/admin/students")
def admin_students(search:Optional[str]=None,db:Session=Depends(db),u:User=Depends(admin_only)):
    q=db.query(User).filter(User.role=="student")
    if search: q=q.filter((User.name.ilike(f"%{search}%"))|(User.email.ilike(f"%{search}%"))|(User.matric_no.ilike(f"%{search}%")))
    out=[]
    for s in q.order_by(User.created_at.desc()).limit(500).all():
        at=db.query(Attempt).filter(Attempt.user_id==s.id).all(); avg=round(sum(a.percentage for a in at)/len(at),2) if at else 0
        out.append({"id":s.id,"name":s.name,"email":s.email,"matric_no":s.matric_no,"level":s.level,"department":s.department,"active":s.is_active,"attempts":len(at),"average":avg,"created_at":s.created_at.isoformat()})
    return out

@app.get("/api/admin/students/{student_id}")
def admin_student(student_id:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    s=db.get(User,student_id)
    if not s or s.role!="student": raise HTTPException(404,"Student not found")
    ats=db.query(Attempt).filter(Attempt.user_id==s.id).order_by(Attempt.created_at.desc()).all()
    return {"student":{"id":s.id,"name":s.name,"email":s.email,"matric_no":s.matric_no,"level":s.level,"department":s.department,"active":s.is_active,"created_at":s.created_at.isoformat()},"attempts":[{"id":a.id,"percentage":a.percentage,"score":a.score,"total":a.total,"created_at":a.created_at.isoformat()} for a in ats],"average":round(sum(a.percentage for a in ats)/len(ats),2) if ats else 0}

@app.post("/api/admin/courses")
def add_course(x:CourseIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    if db.query(Course).filter(Course.code==x.code.upper()).first(): raise HTTPException(409,"Course code already exists")
    c=Course(code=x.code.upper(),title=x.title,description=x.description,level=x.level); db.add(c); db.commit(); db.refresh(c); return {"id":c.id,"code":c.code,"title":c.title}

@app.put("/api/admin/courses/{cid}")
def edit_course(cid:int,x:CourseIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    c=db.get(Course,cid)
    if not c: raise HTTPException(404,"Course not found")
    c.code=x.code.upper(); c.title=x.title; c.description=x.description; c.level=x.level; db.commit(); return {"ok":True}

@app.delete("/api/admin/courses/{cid}")
def delete_course(cid:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    c=db.get(Course,cid)
    if not c: raise HTTPException(404,"Course not found")
    db.delete(c); db.commit(); return {"ok":True}

@app.post("/api/admin/topics")
def add_topic(x:TopicIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    if not db.get(Course,x.course_id): raise HTTPException(404,"Course not found")
    t=Topic(**x.model_dump()); db.add(t); db.commit(); db.refresh(t); return {"id":t.id,"title":t.title}

@app.delete("/api/admin/topics/{tid}")
def delete_topic(tid:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    t=db.get(Topic,tid)
    if not t: raise HTTPException(404,"Topic not found")
    db.delete(t); db.commit(); return {"ok":True}

@app.post("/api/admin/questions")
def add_question(x:QuestionIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    if not 0<=x.correct_answer<=3: raise HTTPException(400,"correct_answer must be 0, 1, 2 or 3")
    if not db.get(Course,x.course_id) or not db.get(Topic,x.topic_id): raise HTTPException(404,"Course/topic not found")
    q=Question(**x.model_dump()); db.add(q); db.commit(); db.refresh(q); return qdict(q,True)

@app.put("/api/admin/questions/{qid}")
def edit_question(qid:int,x:QuestionIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    q=db.get(Question,qid)
    if not q: raise HTTPException(404,"Question not found")
    @app.put("/api/admin/questions/{qid}")
def edit_question(qid:int,x:QuestionIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    q=db.get(Question,qid)
    if not q: raise HTTPException(404,"Question not found")
    if not 0<=x.correct_answer<=3: raise HTTPException(400,"correct_answer must be 0, 1, 2 or 3")
    topic=db.get(Topic,x.topic_id)
    if not topic or topic.course_id!=x.course_id: raise HTTPException(400,"Topic does not belong to the selected course")
    for k,v in x.model_dump().items(): setattr(q,k,v)
    db.commit(); return {"ok":True}
    db.commit(); return {"ok":True}

@app.delete("/api/admin/questions/{qid}")
def delete_question(qid:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    q=db.get(Question,qid)
    if not q: raise HTTPException(404,"Question not found")
    db.delete(q); db.commit(); return {"ok":True}

@app.post("/api/admin/questions/import")
def import_questions(file:UploadFile=File(...),db:Session=Depends(db),u:User=Depends(admin_only)):
    raw=file.file.read().decode("utf-8-sig"); reader=csv.DictReader(io.StringIO(raw)); required={"course","topic","question","option_a","option_b","option_c","option_d","correct_answer"}
    if not required.issubset(set(reader.fieldnames or [])): raise HTTPException(400,"CSV headers must include: "+", ".join(sorted(required)))
    added=0; errors=[]
    for i,row in enumerate(reader,start=2):
        try:
            course=db.query(Course).filter(Course.code==row["course"].strip().upper()).first()
            if not course: raise ValueError("course code not found")
            topic=db.query(Topic).filter(Topic.course_id==course.id,Topic.title==row["topic"].strip()).first()
            if not topic: raise ValueError("topic not found under course")
            ans=int(row["correct_answer"]); 
            if ans not in range(4): raise ValueError("correct_answer must be 0-3")
            db.add(Question(course_id=course.id,topic_id=topic.id,question=row["question"].strip(),option_a=row["option_a"],option_b=row["option_b"],option_c=row["option_c"],option_d=row["option_d"],correct_answer=ans,explanation=row.get("explanation","") or "",difficulty=(row.get("difficulty","medium") or "medium").lower()))
            added+=1
        except Exception as e: errors.append({"row":i,"error":str(e)})
    db.commit(); return {"added":added,"errors":errors}

@app.get("/api/admin/questions")
def admin_questions(course_id:Optional[int]=None,db:Session=Depends(db),u:User=Depends(admin_only)):
    q=db.query(Question)
    if course_id:q=q.filter(Question.course_id==course_id)
    return [qdict(x,True) for x in q.order_by(Question.id.desc()).limit(500).all()]

@app.post("/api/admin/announcements")
def add_announcement(x:AnnouncementIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    a=Announcement(**x.model_dump()); db.add(a); db.commit(); return {"ok":True}

@app.delete("/api/admin/announcements/{aid}")
def del_announcement(aid:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    a=db.get(Announcement,aid)
    if not a: raise HTTPException(404,"Announcement not found")
    db.delete(a); db.commit(); return {"ok":True}

@app.post("/api/admin/resources")
def add_resource(x:ResourceIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    r=Resource(**x.model_dump()); db.add(r); db.commit(); return {"ok":True}

@app.delete("/api/admin/resources/{rid}")
def del_resource(rid:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    r=db.get(Resource,rid)
    if not r: raise HTTPException(404,"Resource not found")
    db.delete(r); db.commit(); return {"ok":True}
