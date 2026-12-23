-- Replace the short preview with the normal live-listing email (Eric format) for McKenna, to Mike only, from the support address.
DELETE FROM scheduled_mail WHERE id='mck-groups-preview-1223' AND sent_at IS NULL;
INSERT INTO scheduled_mail (id,to_email,subject,lines,label,url,send_at,html) VALUES ('mck-live-preview-1223','mike.quinn8989@gmail.com','[PREVIEW] Your listing is live, McKenna','[]','See your live listing','https://astroprostudentresourcecenter.com/sublease-listing.html?id=dqkiwqii430f','2026-12-23T18:18:17.000Z','<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F4F1EA;font-family:Arial,Helvetica,sans-serif;color:#101B3D">
<div style="display:none;max-height:0;overflow:hidden;color:#F4F1EA">Your flyer was submitted to 7 Facebook groups. Here''s how to work your War Room each day.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F1EA"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#101B3D;padding:22px 28px">
<div style="font-size:24px;font-weight:800;color:#ffffff;letter-spacing:.3px">AstroPro</div>
<div style="font-size:11px;font-weight:700;color:#FF7A3D;letter-spacing:3px;margin-top:3px">STUDENT RESOURCE CENTER</div></td></tr>
<tr><td style="padding:30px 28px 8px">
<div style="font-size:28px;line-height:1.15;font-weight:800;color:#101B3D">Your listing is live, McKenna.</div>
<p style="font-size:16px;line-height:1.55;margin:14px 0 0">Hi McKenna,</p>
<p style="font-size:16px;line-height:1.55;margin:10px 0 0">Your place at Nexus Point Apartments is live, and we put your flyer in front of Bozeman students today. Here is where things stand:</p></td></tr>
<tr><td style="padding:14px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF3E8;border-radius:12px"><tr><td style="padding:18px 20px;font-size:16px;line-height:1.6">
<b style="color:#E4561A">Submitted to 7 Facebook groups</b>.</td></tr></table></td></tr>
<tr><td align="center" style="padding:24px 28px 6px"><a href="https://astroprostudentresourcecenter.com/sublease-listing.html?id=dqkiwqii430f" style="display:inline-block;background:#FF7A3D;color:#101B3D;font-weight:800;font-size:17px;text-decoration:none;padding:15px 30px;border-radius:30px">See your live listing</a></td></tr>
<tr><td style="padding:26px 28px 0"><div style="font-size:21px;font-weight:800">How to use your War Room each day</div>
<p style="font-size:15px;line-height:1.55;margin:8px 0 0;color:#3B4668">Give it ten minutes a day. The students who do this get answers fastest.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;font-size:15px;line-height:1.5">
<tr><td width="34" valign="top" style="padding:8px 0"><div style="background:#101B3D;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:800">1</div></td><td style="padding:8px 0"><b>Open your War Room.</b> Go to My War Room, enter this email address, and we send you a sign-in link.</td></tr>
<tr><td valign="top" style="padding:8px 0"><div style="background:#101B3D;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:800">2</div></td><td style="padding:8px 0"><b>Check Messages first.</b> Every inquiry lands in one inbox and also reaches you by email. Fast replies win. We flag messages with common rental-scam wording.</td></tr>
<tr><td valign="top" style="padding:8px 0"><div style="background:#101B3D;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:800">3</div></td><td style="padding:8px 0"><b>Run the Listing Coach.</b> It scores your listing out of 100 and lists quick fixes. Better photos and details bring more messages.</td></tr>
<tr><td valign="top" style="padding:8px 0"><div style="background:#101B3D;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:800">4</div></td><td style="padding:8px 0"><b>Do today''s step in your 30-day plan.</b> It is laid out day by day with links, so you never wonder what to do next.</td></tr>
<tr><td valign="top" style="padding:8px 0"><div style="background:#101B3D;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:800">5</div></td><td style="padding:8px 0"><b>Post in one or two more places.</b> The Posting Kit has your flyer, a story image and ready-to-post ads, plus direct links to 20+ platforms for your city. You press submit on each one.</td></tr>
<tr><td valign="top" style="padding:8px 0"><div style="background:#101B3D;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:800">6</div></td><td style="padding:8px 0"><b>Reach out with Lead Finder.</b> Use the ready-made searches to find students who need housing near Montana State, then send them a message template.</td></tr>
</table></td></tr>
<tr><td align="center" style="padding:18px 28px 6px"><a href="https://astroprostudentresourcecenter.com/sublease-manage.html" style="display:inline-block;background:#101B3D;color:#ffffff;font-weight:800;font-size:16px;text-decoration:none;padding:14px 28px;border-radius:30px">Open my War Room</a></td></tr>
<tr><td style="padding:22px 28px 0"><p style="font-size:15px;line-height:1.55;margin:0;color:#3B4668"><b style="color:#101B3D">One safety rule:</b> never send a deposit or rent before you have met the person and seen the lease transfer approved by your landlord.</p>
<p style="font-size:15px;line-height:1.55;margin:14px 0 0">If you get a tour booked or find someone, reply to this email and tell us. We would love to know it worked. Questions? Just reply, a real person reads these.</p>
<p style="font-size:15px;line-height:1.55;margin:16px 0 0">Good luck, McKenna.<br><b>The AstroPro Student Resource Center team</b></p></td></tr>
<tr><td style="padding:26px 28px 24px"><div style="border-top:1px solid #E5E0D4;padding-top:16px;font-size:12px;line-height:1.5;color:#7A8199">AstroPro Student Resource Center · <a href="https://astroprostudentresourcecenter.com/" style="color:#7A8199">astroprostudentresourcecenter.com</a><br>You are receiving this because you listed a room in the Sublease War Room.</div></td></tr>
</table></td></tr></table></body></html>');
