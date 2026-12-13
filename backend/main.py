import os, csv, io, random, secrets, json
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


# V1.1 persistent student features. These are additive tables; existing records remain intact.
class StudyTask(Base):
    __tablename__ = "study_tasks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    due_date: Mapped[str] = mapped_column(String(20))
    minutes: Mapped[int] = mapped_column(Integer, default=30)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class Bookmark(Base):
    __tablename__ = "bookmarks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    resource_id: Mapped[Optional[int]] = mapped_column(ForeignKey("resources.id", ondelete="SET NULL"), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    url: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class UserPreference(Base):
    __tablename__ = "user_preferences"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    theme: Mapped[str] = mapped_column(String(20), default="light")
    compact: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class StudyMaterial(Base):
    __tablename__ = "study_materials"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    course_id: Mapped[Optional[int]] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"), nullable=True)
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(120))
    extracted_text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class CourseMaterial(Base):
    __tablename__ = "course_materials"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    uploaded_by: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(120))
    extracted_text: Mapped[str] = mapped_column(Text, default="")
    key_points: Mapped[str] = mapped_column(Text, default="[]")
    topic_sections: Mapped[str] = mapped_column(Text, default="[]")
    ai_status: Mapped[str] = mapped_column(String(30), default="pending")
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
    # Deliberately do not create sample courses, topics or questions.
    # Administrators build the departmental catalogue themselves.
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
class TutorIn(BaseModel): message:str; history:list[dict]=[]; course_id:Optional[int]=None; topic_id:Optional[int]=None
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
    question=x.message.strip()
    if not question: raise HTTPException(400,"Enter a question for the tutor")
    if len(question)>12000: raise HTTPException(413,"Tutor question is too long")
    # Retrieve course/topic materials when the student has selected a learning context.
    material_query=db.query(CourseMaterial)
    if x.course_id: material_query=material_query.filter(CourseMaterial.course_id==x.course_id)
    if x.topic_id: material_query=material_query.filter((CourseMaterial.topic_id==x.topic_id)|(CourseMaterial.topic_id.is_(None)))
    materials=material_query.order_by(CourseMaterial.created_at.desc()).limit(8).all()
    selected_topic=db.get(Topic,x.topic_id) if x.topic_id else None
    context=[]
    for m in materials:
        try: sections=json.loads(m.topic_sections or "[]")
        except Exception: sections=[]
        if selected_topic:
            sections=[section for section in sections if isinstance(section,dict) and str(section.get("topic_title","")).strip().casefold()==selected_topic.title.strip().casefold()]
            if not sections and m.topic_id is None:
                continue
        context.append(f"SOURCE: {m.filename}\nEXTRACTED TEXT: {(m.extracted_text or '')[:14000]}\nTOPIC STUDY GUIDE: {json.dumps(sections,ensure_ascii=False)[:9000]}")
    # Also retrieve relevant question-bank explanations as secondary course context.
    words=[w.lower() for w in question.split() if len(w)>3]
    ranked=[]
    for q in db.query(Question).filter(Question.is_active==True).all():
        hay=(q.question+" "+q.explanation).lower(); score=sum(1 for w in words if w in hay)
        if score: ranked.append((score,q))
    ranked.sort(key=lambda z:z[0],reverse=True)
    if ranked:
        context.append("QUESTION BANK REFERENCES:\n"+"\n".join(f"{q.question}\nExplanation: {q.explanation}" for _,q in ranked[:4]))
    key=os.getenv("OPENAI_API_KEY")
    if not key or not OpenAI:
        raise HTTPException(503,"The AI tutor is not configured yet. Add a valid OPENAI_API_KEY to the Render environment, then redeploy the backend.")
    try:
        client=OpenAI(api_key=key)
        model=os.getenv("OPENAI_MODEL","gpt-5-mini")
        history=[]
        for item in (x.history or [])[-12:]:
            role="assistant" if item.get("role")=="assistant" else "user"
            content=str(item.get("text", ""))[:5000]
            if content: history.append({"role":role,"content":content})
        instructions=(
          "You are the FoodTech Academic Hub's expert, broadly capable academic tutor. "
          "You can teach and reason across any academic or practical field, not only Food Technology: "
          "mathematics, engineering, physical and life sciences, computing, humanities, business, "
          "languages, research methods and general knowledge. Adapt to the student's level and stated goal. "
          "Be intellectually rigorous, accurate, clear and patient. Explain mechanisms and reasoning, define "
          "technical terms, show equations and units where relevant, work through examples step by step, "
          "and distinguish established facts from uncertainty. For calculations, show assumptions and check units. "
          "For current, jurisdiction-specific or high-stakes matters, state limitations and do not invent facts. "
          "When course materials are supplied, treat them as the primary source for questions about those materials; "
          "preserve their terminology and clearly distinguish source-based content from broader knowledge. "
          "Never pretend to have read material that is not in the supplied context. Ask one focused clarification only when essential. "
          "Do not simply give answers to homework when guided teaching would better support learning; explain the method."
        )
        material_context="\n\nUPLOADED COURSE MATERIAL CONTEXT (use when relevant; identify it as source material):\n"+"\n\n".join(context) if context else "\nNo uploaded course material was selected or matched. Answer from your general knowledge and say when uncertain."
        input_messages=history+[ {"role":"user","content":question+material_context} ]
        response=client.responses.create(model=model,instructions=instructions,input=input_messages)
        answer=getattr(response,"output_text","") or "I could not generate a response. Please try again."
        return {"answer":answer,"grounded":bool(context),"model":model,"material_sources":[m.filename for m in materials]}
    except HTTPException: raise
    except Exception as e:
        raise HTTPException(502,"The AI tutor could not complete this response. Check the OpenAI model/API configuration and try again.")

# Admin CRUD / oversight
@app.delete("/api/admin/catalogue")
def clear_catalogue(db:Session=Depends(db),u:User=Depends(admin_only)):
    # Explicit reset: removes all courses and their topics/questions/course materials.
    # Historical attempts remain, with their course references set to NULL.
    db.query(CourseMaterial).delete(synchronize_session=False)
    db.query(Question).delete(synchronize_session=False)
    db.query(Topic).delete(synchronize_session=False)
    db.query(Course).delete(synchronize_session=False)
    db.commit()
    return {"ok":True,"message":"All courses, topics, questions and shared course materials were removed."}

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
    if not 0 <= x.correct_answer <= 3:
        raise HTTPException(400,"correct_answer must be 0, 1, 2 or 3")
    course=db.get(Course,x.course_id)
    topic=db.get(Topic,x.topic_id)
    if not course or not topic:
        raise HTTPException(404,"Course/topic not found")
    if topic.course_id != x.course_id:
        raise HTTPException(400,"Topic does not belong to the selected course")
    q=Question(**x.model_dump())
    db.add(q); db.commit(); db.refresh(q)
    return {"id":q.id,"ok":True}

@app.put("/api/admin/questions/{qid}")
def edit_question(qid:int,x:QuestionIn,db:Session=Depends(db),u:User=Depends(admin_only)):
    q=db.get(Question,qid)
    if not q:
        raise HTTPException(404,"Question not found")
    if not 0 <= x.correct_answer <= 3:
        raise HTTPException(400,"correct_answer must be 0, 1, 2 or 3")
    topic=db.get(Topic,x.topic_id)
    if not topic or topic.course_id != x.course_id:
        raise HTTPException(400,"Topic does not belong to the selected course")
    for k,v in x.model_dump().items():
        setattr(q,k,v)
    db.commit()
    return {"ok":True}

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


# ------------------------- V1.1 student APIs -------------------------
from pydantic import Field
from urllib.parse import urlparse

class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    date: str
    minutes: int = Field(default=30, ge=5, le=1440)
class BookmarkIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    url: str
    description: str = ""
class PreferenceIn(BaseModel):
    theme: str = "light"
    compact: bool = False

@app.get("/api/planner")
def get_planner(db:Session=Depends(db),u:User=Depends(auth_user)):
    rows=db.query(StudyTask).filter(StudyTask.user_id==u.id).order_by(StudyTask.due_date.asc(),StudyTask.id.desc()).all()
    return [{"id":r.id,"title":r.title,"date":r.due_date,"minutes":r.minutes,"done":r.done} for r in rows]

@app.post("/api/planner")
def create_task(x:TaskIn,db:Session=Depends(db),u:User=Depends(auth_user)):
    try: datetime.strptime(x.date,"%Y-%m-%d")
    except ValueError: raise HTTPException(400,"date must use YYYY-MM-DD")
    row=StudyTask(user_id=u.id,title=x.title.strip(),due_date=x.date,minutes=x.minutes)
    db.add(row); db.commit(); db.refresh(row)
    return {"id":row.id,"title":row.title,"date":row.due_date,"minutes":row.minutes,"done":row.done}

@app.patch("/api/planner/{task_id}")
def update_task(task_id:int,done:bool,db:Session=Depends(db),u:User=Depends(auth_user)):
    row=db.query(StudyTask).filter_by(id=task_id,user_id=u.id).first()
    if not row: raise HTTPException(404,"Study task not found")
    row.done=done; db.commit(); return {"ok":True,"done":row.done}

@app.delete("/api/planner/{task_id}")
def delete_task(task_id:int,db:Session=Depends(db),u:User=Depends(auth_user)):
    row=db.query(StudyTask).filter_by(id=task_id,user_id=u.id).first()
    if not row: raise HTTPException(404,"Study task not found")
    db.delete(row); db.commit(); return {"ok":True}

@app.get("/api/bookmarks")
def get_bookmarks(db:Session=Depends(db),u:User=Depends(auth_user)):
    rows=db.query(Bookmark).filter_by(user_id=u.id).order_by(Bookmark.created_at.desc()).all()
    return [{"id":r.id,"title":r.title,"url":r.url,"description":r.description} for r in rows]

@app.post("/api/bookmarks")
def add_bookmark(x:BookmarkIn,db:Session=Depends(db),u:User=Depends(auth_user)):
    parsed=urlparse(x.url)
    if parsed.scheme not in ("http","https") or not parsed.netloc: raise HTTPException(400,"A valid http(s) URL is required")
    old=db.query(Bookmark).filter_by(user_id=u.id,url=x.url).first()
    if old: return {"id":old.id,"ok":True,"existing":True}
    row=Bookmark(user_id=u.id,title=x.title.strip(),url=x.url,description=x.description)
    db.add(row); db.commit(); db.refresh(row)
    return {"id":row.id,"ok":True}

@app.delete("/api/bookmarks/{bookmark_id}")
def remove_bookmark(bookmark_id:int,db:Session=Depends(db),u:User=Depends(auth_user)):
    row=db.query(Bookmark).filter_by(id=bookmark_id,user_id=u.id).first()
    if not row: raise HTTPException(404,"Bookmark not found")
    db.delete(row); db.commit(); return {"ok":True}

@app.get("/api/preferences")
def get_preferences(db:Session=Depends(db),u:User=Depends(auth_user)):
    p=db.query(UserPreference).filter_by(user_id=u.id).first()
    return {"theme":p.theme,"compact":p.compact} if p else {"theme":"light","compact":False}

@app.put("/api/preferences")
def save_preferences(x:PreferenceIn,db:Session=Depends(db),u:User=Depends(auth_user)):
    if x.theme not in ("light","dark","system"): raise HTTPException(400,"theme must be light, dark or system")
    p=db.query(UserPreference).filter_by(user_id=u.id).first()
    if not p: p=UserPreference(user_id=u.id); db.add(p)
    p.theme=x.theme; p.compact=x.compact; p.updated_at=datetime.now(timezone.utc)
    db.commit(); return {"ok":True,"theme":p.theme,"compact":p.compact}

@app.get("/api/analytics")
def analytics(db:Session=Depends(db),u:User=Depends(auth_user)):
    attempts=db.query(Attempt).filter_by(user_id=u.id).order_by(Attempt.created_at.asc()).all()
    answers=db.query(AttemptAnswer).join(Attempt,Attempt.id==AttemptAnswer.attempt_id).filter(Attempt.user_id==u.id).all()
    by_topic={}
    for a in answers:
        q=db.get(Question,a.question_id)
        if not q: continue
        topic=db.get(Topic,q.topic_id); name=topic.title if topic else "Unknown"
        row=by_topic.setdefault(name,{"attempted":0,"correct":0})
        row["attempted"]+=1; row["correct"]+=int(a.is_correct)
    topics=[{"topic":k,"attempted":v["attempted"],"correct":v["correct"],"accuracy":round(v["correct"]/v["attempted"]*100,2)} for k,v in by_topic.items()]
    weak=sorted([t for t in topics if t["attempted"]>=2],key=lambda t:t["accuracy"])
    return {"total_attempts":len(attempts),"average":round(sum(a.percentage for a in attempts)/len(attempts),2) if attempts else 0,"best_score":max((a.percentage for a in attempts),default=0),"topic_performance":topics,"weak_topics":weak[:5],"history":[{"date":a.created_at.isoformat(),"percentage":a.percentage,"score":a.score,"total":a.total} for a in attempts[-30:]]}

@app.get("/api/achievements")
def achievements(db:Session=Depends(db),u:User=Depends(auth_user)):
    ats=db.query(Attempt).filter_by(user_id=u.id).order_by(Attempt.created_at.asc()).all()
    xp=sum(max(5,round(a.percentage)) for a in ats)
    days={a.created_at.date() for a in ats}; streak=0; day=datetime.now(timezone.utc).date()
    if day not in days: day=day-timedelta(days=1)
    while day in days: streak+=1; day=day-timedelta(days=1)
    badges=[{"id":"first_session","title":"First Steps","unlocked":len(ats)>=1},{"id":"five_sessions","title":"Consistent Learner","unlocked":len(ats)>=5},{"id":"high_score","title":"High Achiever","unlocked":any(a.percentage>=80 for a in ats)},{"id":"streak3","title":"Three-Day Streak","unlocked":streak>=3},{"id":"xp500","title":"500 XP","unlocked":xp>=500}]
    return {"xp":xp,"streak":streak,"badges":badges,"unlocked":sum(b["unlocked"] for b in badges)}

def extract_uploaded_document(filename:str,data:bytes)->str:
    name=(filename or "").lower()
    if name.endswith(".pdf"):
        from pypdf import PdfReader
        return "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(data)).pages)
    if name.endswith(".docx"):
        from docx import Document
        return "\n".join(p.text for p in Document(io.BytesIO(data)).paragraphs)
    if name.endswith(".pptx"):
        from pptx import Presentation
        prs=Presentation(io.BytesIO(data))
        return "\n".join(sh.text for slide in prs.slides for sh in slide.shapes if hasattr(sh,"text"))
    raise HTTPException(400,"Only PDF, DOCX and PPTX files are supported")

def build_material_guide(text_content:str, course:Course, topics:list[Topic]):
    key=os.getenv("OPENAI_API_KEY")
    if not key or not OpenAI:
        return [], [], "ai_not_configured"
    topic_names=[t.title for t in topics]
    prompt=(
      "Analyse the supplied academic course document. Extract accurate, useful learning content for students. "
      "Do not add facts that are not supported by the document. Return valid JSON only with this schema: "
      "{\"overview\":\"...\",\"key_points\":[\"...\"],\"topics\":[{" 
      "\"topic_title\":\"...\",\"key_points\":[\"...\"],\"explanation\":\"...\","
      "\"important_terms\":[\"...\"],\"review_questions\":[\"...\"]}]} . "
      "Organise the content into distinct teachable topics/subtopics in the order found. "
      "If the supplied course topics match, use their exact titles; otherwise create clear topic titles. "
      "Do not force unrelated material into the supplied topic list. Include equations, definitions, processes, "
      "examples and cautions only where present in the source. Course: "+course.code+" — "+course.title+
      ". Existing course topics: "+json.dumps(topic_names,ensure_ascii=False)+"\n\nDOCUMENT TEXT:\n"+text_content[:100000]
    )
    try:
        client=OpenAI(api_key=key)
        response=client.responses.create(model=os.getenv("OPENAI_MODEL","gpt-5-mini"),input=prompt)
        raw=(getattr(response,"output_text","") or "").strip()
        if raw.startswith("```"):
            raw=raw.strip("`"); raw=raw[raw.find("\n")+1:] if "\n" in raw else raw
        data=json.loads(raw)
        return data.get("key_points",[]),data.get("topics",[]),"ready"
    except Exception:
        return [], [], "extraction_only"

@app.post("/api/admin/course-materials/upload")
def upload_course_material(file:UploadFile=File(...),course_id:int=Query(...),topic_id:Optional[int]=None,db:Session=Depends(db),u:User=Depends(admin_only)):
    data=file.file.read()
    if len(data)>20*1024*1024: raise HTTPException(413,"Maximum upload size is 20 MB")
    course=db.get(Course,course_id)
    if not course: raise HTTPException(404,"Course not found")
    if topic_id:
        topic=db.get(Topic,topic_id)
        if not topic or topic.course_id!=course_id: raise HTTPException(400,"Selected topic does not belong to this course")
    try: extracted=extract_uploaded_document(file.filename or "",data)
    except ImportError: raise HTTPException(500,"Document extraction dependency is missing")
    if not extracted.strip(): raise HTTPException(422,"No readable text was extracted. The file may be scanned; OCR is not enabled yet.")
    topics=db.query(Topic).filter(Topic.course_id==course_id).all()
    if topic_id:
        topics=[db.get(Topic,topic_id)]
    key_points,sections,status=build_material_guide(extracted,course,topics)
    if topic_id and sections:
        selected=db.get(Topic,topic_id)
        sections=[dict(section,topic_title=selected.title) if isinstance(section,dict) else section for section in sections]
    elif status=="ready":
        # Turn AI-detected sections into real course topics so students can browse them individually.
        existing={t.title.strip().casefold() for t in topics}
        for section in sections:
            if not isinstance(section,dict): continue
            title=str(section.get("topic_title") or "").strip()
            if title and title.casefold() not in existing:
                db.add(Topic(course_id=course_id,title=title,description="Topic organised from uploaded course material."))
                existing.add(title.casefold())
    row=CourseMaterial(course_id=course_id,uploaded_by=u.id,topic_id=topic_id,filename=file.filename or "course-material",content_type=file.content_type or "application/octet-stream",extracted_text=extracted[:500000],key_points=json.dumps(key_points,ensure_ascii=False),topic_sections=json.dumps(sections,ensure_ascii=False),ai_status=status)
    db.add(row); db.commit(); db.refresh(row)
    return {"id":row.id,"filename":row.filename,"characters_extracted":len(extracted),"ai_status":status,"key_points":key_points,"topic_sections":sections,"message":"Material uploaded and processed." if status=="ready" else "Text extracted. Configure OPENAI_API_KEY on Render to generate AI key points and topic guides."}

@app.get("/api/course-materials")
def list_course_materials(course_id:int,topic_id:Optional[int]=None,db:Session=Depends(db)):
    q=db.query(CourseMaterial).filter(CourseMaterial.course_id==course_id)
    if topic_id: q=q.filter((CourseMaterial.topic_id==topic_id)|(CourseMaterial.topic_id.is_(None)))
    rows=q.order_by(CourseMaterial.created_at.desc()).all()
    output=[]
    for r in rows:
        try: sections=json.loads(r.topic_sections or "[]")
        except Exception: sections=[]
        try: points=json.loads(r.key_points or "[]")
        except Exception: points=[]
        output.append({"id":r.id,"course_id":r.course_id,"topic_id":r.topic_id,"filename":r.filename,"key_points":points,"topic_sections":sections,"ai_status":r.ai_status,"created_at":r.created_at.isoformat()})
    return output

@app.get("/api/course-materials/{material_id}")
def get_course_material(material_id:int,db:Session=Depends(db)):
    row=db.get(CourseMaterial,material_id)
    if not row: raise HTTPException(404,"Course material not found")
    try: sections=json.loads(row.topic_sections or "[]")
    except Exception: sections=[]
    try: points=json.loads(row.key_points or "[]")
    except Exception: points=[]
    return {"id":row.id,"course_id":row.course_id,"topic_id":row.topic_id,"filename":row.filename,"text":row.extracted_text,"key_points":points,"topic_sections":sections,"ai_status":row.ai_status}

@app.delete("/api/admin/course-materials/{material_id}")
def delete_course_material(material_id:int,db:Session=Depends(db),u:User=Depends(admin_only)):
    row=db.get(CourseMaterial,material_id)
    if not row: raise HTTPException(404,"Course material not found")
    db.delete(row); db.commit(); return {"ok":True}

@app.post("/api/materials/upload")
def upload_material(file:UploadFile=File(...),course_id:Optional[int]=None,db:Session=Depends(db),u:User=Depends(auth_user)):
    name=(file.filename or "").lower(); data=file.file.read()
    if len(data)>12*1024*1024: raise HTTPException(413,"Maximum upload size is 12 MB")
    extracted=""
    try:
        if name.endswith(".pdf"):
            from pypdf import PdfReader
            reader=PdfReader(io.BytesIO(data)); extracted="\n".join(page.extract_text() or "" for page in reader.pages)
        elif name.endswith(".docx"):
            from docx import Document
            doc=Document(io.BytesIO(data)); extracted="\n".join(p.text for p in doc.paragraphs)
        elif name.endswith(".pptx"):
            from pptx import Presentation
            prs=Presentation(io.BytesIO(data)); extracted="\n".join(sh.text for slide in prs.slides for sh in slide.shapes if hasattr(sh,"text"))
        else: raise HTTPException(400,"Only PDF, DOCX and PPTX files are supported")
    except HTTPException: raise
    except ImportError: raise HTTPException(500,"Document extraction dependency is missing; install pypdf, python-docx and python-pptx")
    except Exception as e: raise HTTPException(400,"Unable to extract this document")
    if course_id and not db.get(Course,course_id): raise HTTPException(404,"Course not found")
    row=StudyMaterial(user_id=u.id,course_id=course_id,filename=file.filename or "study-material",content_type=file.content_type or "application/octet-stream",extracted_text=extracted[:500000])
    db.add(row); db.commit(); db.refresh(row)
    return {"id":row.id,"filename":row.filename,"characters_extracted":len(extracted),"key_points_available":bool(extracted.strip())}

@app.get("/api/materials")
def list_materials(db:Session=Depends(db),u:User=Depends(auth_user)):
    rows=db.query(StudyMaterial).filter_by(user_id=u.id).order_by(StudyMaterial.created_at.desc()).limit(100).all()
    return [{"id":r.id,"filename":r.filename,"course_id":r.course_id,"characters_extracted":len(r.extracted_text or ""),"created_at":r.created_at.isoformat()} for r in rows]

@app.get("/api/materials/{material_id}")
def read_material(material_id:int,db:Session=Depends(db),u:User=Depends(auth_user)):
    row=db.query(StudyMaterial).filter_by(id=material_id,user_id=u.id).first()
    if not row: raise HTTPException(404,"Study material not found")
    return {"id":row.id,"filename":row.filename,"text":row.extracted_text}

@app.delete("/api/materials/{material_id}")
def delete_material(material_id:int,db:Session=Depends(db),u:User=Depends(auth_user)):
    row=db.query(StudyMaterial).filter_by(id=material_id,user_id=u.id).first()
    if not row: raise HTTPException(404,"Study material not found")
    db.delete(row); db.commit(); return {"ok":True}
