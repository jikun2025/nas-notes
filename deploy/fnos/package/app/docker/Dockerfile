# 轻签（nas-notes）运行镜像：与仓库根目录 Dockerfile 等价，
# 只是把构建上下文缩到 app/docker/（飞牛打包时只带这个目录）。
FROM python:3.13-alpine

ENV PYTHONUNBUFFERED=1 \
    PORT=8080 \
    DATA_DIR=/data \
    TZ=Asia/Shanghai

WORKDIR /app
COPY src/server.py /app/server.py
COPY src/static /app/static
RUN mkdir -p /data

EXPOSE 8080
VOLUME ["/data"]

CMD ["python", "/app/server.py"]
