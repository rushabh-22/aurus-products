FROM nginx:1.25-alpine

ARG NEXUS_COMMON_SERVICES_API_URL=
ARG NEXUS_GOOGLE_CLIENT_ID=

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY . /usr/share/nginx/html

RUN sed -i \
  -e "s|__NEXUS_COMMON_SERVICES_API_URL__|${NEXUS_COMMON_SERVICES_API_URL}|g" \
  -e "s|__NEXUS_GOOGLE_CLIENT_ID__|${NEXUS_GOOGLE_CLIENT_ID}|g" \
  /usr/share/nginx/html/nexus-login.html

ENV NEXUS_COMMON_SERVICES_API_URL=$NEXUS_COMMON_SERVICES_API_URL
ENV NEXUS_GOOGLE_CLIENT_ID=$NEXUS_GOOGLE_CLIENT_ID

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
