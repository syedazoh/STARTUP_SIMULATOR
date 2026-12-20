"""Embedding function for decision memory.

A local sentence-transformers model is used for decision memory embeddings
so retrieval remains self-contained alongside the Gemini Interactions API model
that powers agent decisions.
"""
from chromadb.utils.embedding_functions import SentenceTransformerEmbeddingFunction

EMBEDDING_MODEL_NAME = "all-MiniLM-L6-v2"


def get_embedding_function() -> SentenceTransformerEmbeddingFunction:
    return SentenceTransformerEmbeddingFunction(model_name=EMBEDDING_MODEL_NAME)
