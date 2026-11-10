from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from shared.config.settings import settings

# Handle SQLite connect_args for multithreading
connect_args = {"check_same_thread": False} if "sqlite" in settings.DATABASE_URL else {}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db():
    from shared.database import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
