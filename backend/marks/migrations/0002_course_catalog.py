from django.db import migrations

COURSES = [('be', 'B.E / B.Tech', 'Engineering', 8), ('me', 'M.E / M.Tech', 'Engineering', 4), ('ba', 'B.A', 'Arts & Science', 6), ('bsc', 'B.Sc', 'Arts & Science', 6), ('bcom', 'B.Com', 'Arts & Science', 6), ('bca', 'BCA', 'Arts & Science', 6), ('ma', 'M.A', 'Arts & Science', 4), ('msc', 'M.Sc', 'Arts & Science', 4), ('mcom', 'M.Com', 'Arts & Science', 4), ('mca', 'MCA', 'Computer & Management', 4), ('mba', 'MBA', 'Computer & Management', 4), ('dpharm', 'D.Pharm', 'Pharmacy', 4), ('bpharm', 'B.Pharm', 'Pharmacy', 8), ('pharmd', 'Pharm.D', 'Pharmacy', 12), ('radiology', 'B.Sc Radiology', 'Allied Health Sciences', 6), ('mlt', 'B.Sc Medical Laboratory Technology', 'Allied Health Sciences', 6), ('cardiac', 'B.Sc Cardiac Technology', 'Allied Health Sciences', 6), ('ott', 'B.Sc Operation Theatre Technology', 'Allied Health Sciences', 6), ('dialysis', 'B.Sc Dialysis Technology', 'Allied Health Sciences', 6), ('respiratory', 'B.Sc Respiratory Therapy', 'Allied Health Sciences', 6), ('anaesthesia', 'B.Sc Anaesthesia Technology', 'Allied Health Sciences', 6), ('optometry', 'B.Sc Optometry', 'Allied Health Sciences', 6), ('nutrition', 'B.Sc Nutrition & Dietetics', 'Allied Health Sciences', 6), ('psychology', 'B.Sc Psychology', 'Allied Health Sciences', 6)]


def seed(apps, schema_editor):
    Course = apps.get_model("marks", "Course")
    for code, name, category, count in COURSES:
        Course.objects.using(schema_editor.connection.alias).update_or_create(
            code=code, defaults={"name": name, "category": category, "total_semesters": count}
        )

class Migration(migrations.Migration):
    dependencies = [("marks", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
