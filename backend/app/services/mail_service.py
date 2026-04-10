import smtplib
from email.message import EmailMessage
from flask import current_app


def send_mail(to_email: str, subject: str, body: str) -> None:
    mode = current_app.config["MAIL_MODE"]
    if mode == "console":
        print(f"MAIL to={to_email} subject={subject} body={body}")
        return

    msg = EmailMessage()
    msg["From"] = current_app.config["MAIL_FROM"]
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)

    with smtplib.SMTP(current_app.config["MAIL_SMTP_HOST"], current_app.config["MAIL_SMTP_PORT"]) as smtp:
        smtp.starttls()
        if current_app.config["MAIL_SMTP_USER"]:
            smtp.login(current_app.config["MAIL_SMTP_USER"], current_app.config["MAIL_SMTP_PASS"])
        smtp.send_message(msg)
