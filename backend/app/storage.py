"""Private, branch-scoped Neon S3 storage. Credentials never reach the browser."""
from functools import lru_cache
from uuid import uuid4

import boto3
from botocore.config import Config

from .config import settings


def enabled() -> bool:
    return bool(settings.aws_endpoint_url_s3)


@lru_cache(maxsize=1)
def client():
    if not all((settings.aws_endpoint_url_s3, settings.aws_access_key_id,
                settings.aws_secret_access_key, settings.aws_region)):
        raise RuntimeError("Neon Object Storage environment variables are incomplete")
    return boto3.client(
        "s3",
        endpoint_url=settings.aws_endpoint_url_s3,
        aws_access_key_id=settings.aws_access_key_id,
        aws_secret_access_key=settings.aws_secret_access_key,
        region_name=settings.aws_region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            connect_timeout=10,
            read_timeout=30,
            retries={"max_attempts": 2, "mode": "standard"},
        ),
    )


def upload_image(product_id: int, data: bytes, mime: str) -> str:
    key = f"products/{product_id}/{uuid4().hex}"
    client().put_object(
        Bucket=settings.product_images_bucket, Key=key, Body=data,
        ContentType=mime, CacheControl="private, max-age=300",
    )
    return key


def image_url(key: str) -> str:
    return client().generate_presigned_url(
        "get_object", Params={"Bucket": settings.product_images_bucket, "Key": key},
        ExpiresIn=300,
    )


def delete_image(key: str) -> None:
    client().delete_object(Bucket=settings.product_images_bucket, Key=key)
